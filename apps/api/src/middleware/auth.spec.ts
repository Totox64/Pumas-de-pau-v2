import { Hono } from 'hono';
import { setSignedCookie } from 'hono/cookie';
import type { AppEnv } from '../bindings';
import { requireAnyRole, requireAuth, requireRole } from './auth';
import { createSession } from '../auth/session';
import { SESSION_COOKIE as COOKIE_NAME } from '../auth/cookies';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import { createApp } from '../app';
import type { UserRecord } from '../auth/users';
import type { Role } from '@pumas/shared-contracts';

const SECRET = 'test-secret-please-change';

function userWithRoles(roles: Role[]): UserRecord {
  return {
    id: `user-${roles.join('+') || 'none'}`,
    email: 'x@example.com',
    firstName: 'X',
    lastName: 'Y',
    birthDate: '1990-01-01',
    licenceNumber: null,
    categoryId: null,
    roles,
    teamIds: [],
    diplomas: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    password: { hash: 'h', salt: 's', iterations: 100 },
  };
}

/**
 * Monte une app de test avec une route protégée par `guard`, et fabrique un
 * cookie signé valide pour une session KV donnée.
 */
function appWith(
  guard: ReturnType<typeof requireRole> | typeof requireAuth,
  kv: FakeKVNamespace,
) {
  const app = new Hono<AppEnv>();
  const env = {
    SESSIONS: kv,
    SESSION_SECRET: SECRET,
  } as unknown as AppEnv['Bindings'];

  // Petit utilitaire de route pour forger un cookie signé (émule un login).
  app.post('/__login', async (c) => {
    const sessionId = c.req.query('sid') ?? '';
    await setSignedCookie(c, COOKIE_NAME, sessionId, SECRET);
    return c.body(null, 204);
  });

  app.get('/protected', guard, (c) =>
    c.json({ roles: c.get('session').roles }),
  );

  return {
    request: (path: string, init?: RequestInit) => app.request(path, init, env),
  };
}

async function signedCookieFor(sessionId: string): Promise<string> {
  // Rejoue setSignedCookie hors requête pour extraire l'en-tête Set-Cookie.
  const app = new Hono();
  app.get('/', async (c) => {
    await setSignedCookie(c, COOKIE_NAME, sessionId, SECRET);
    return c.body(null, 204);
  });
  const res = await app.request('/');
  const setCookie = res.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0]; // "pumas_session=<value>"
}

describe('middleware d’autorisation — rôles indépendants, sans hiérarchie (DT-006)', () => {
  it('refuse (401) un public non authentifié sur une route interne', async () => {
    const kv = new FakeKVNamespace();
    const { request } = appWith(requireAuth, kv);

    const res = await request('/protected');

    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'UNAUTHENTICATED', message: expect.any(String) },
    });
  });

  it('refuse (401) un cookie signé pointant une session inexistante', async () => {
    const kv = new FakeKVNamespace();
    const { request } = appWith(requireAuth, kv);
    const cookie = await signedCookieFor('ghost-session');

    const res = await request('/protected', { headers: { cookie } });

    expect(res.status).toBe(401);
  });

  it('autorise un membre authentifié et expose sa session', async () => {
    const kv = new FakeKVNamespace();
    const sessionId = await createSession(
      kv as unknown as KVNamespace,
      userWithRoles(['joueur']),
    );
    const { request } = appWith(requireAuth, kv);
    const cookie = await signedCookieFor(sessionId);

    const res = await request('/protected', { headers: { cookie } });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ roles: ['joueur'] });
  });

  it('refuse (403) un coach sur une route réservée au bureau-admin', async () => {
    const kv = new FakeKVNamespace();
    const sessionId = await createSession(
      kv as unknown as KVNamespace,
      userWithRoles(['coach']),
    );
    const { request } = appWith(requireRole('bureau-admin'), kv);
    const cookie = await signedCookieFor(sessionId);

    const res = await request('/protected', { headers: { cookie } });

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'FORBIDDEN', message: expect.any(String) },
    });
  });

  it('un bureau-admin sans coach est refusé (403) sur une route coach — pas de hiérarchie', async () => {
    const kv = new FakeKVNamespace();
    const { request } = appWith(requireRole('coach'), kv);
    const sid = await createSession(
      kv as unknown as KVNamespace,
      userWithRoles(['bureau-admin']),
    );
    const res = await request('/protected', {
      headers: { cookie: await signedCookieFor(sid) },
    });
    expect(res.status).toBe(403);
  });

  it('requireAuth accepte un compte sans aucun rôle', async () => {
    const kv = new FakeKVNamespace();
    const { request } = appWith(requireAuth, kv);
    const sid = await createSession(
      kv as unknown as KVNamespace,
      userWithRoles([]),
    );
    const res = await request('/protected', {
      headers: { cookie: await signedCookieFor(sid) },
    });
    expect(res.status).toBe(200);
  });

  it('refuse (401) un cookie non signé / falsifié', async () => {
    const kv = new FakeKVNamespace();
    const sessionId = await createSession(
      kv as unknown as KVNamespace,
      userWithRoles(['joueur']),
    );
    const { request } = appWith(requireAuth, kv);

    // Cookie posant l'identifiant en clair, sans signature valide.
    const res = await request('/protected', {
      headers: { cookie: `${COOKIE_NAME}=${sessionId}` },
    });

    expect(res.status).toBe(401);
  });
});

function harness() {
  const app = createApp();
  // Route de test montée sous /api pour exercer le middleware seul.
  app.route(
    '/',
    new Hono<AppEnv>().get(
      '/probe',
      requireAnyRole('coach', 'bureau-admin'),
      (c) => c.json({ ok: c.get('session').email }, 200),
    ),
  );
  const db = new FakeD1Database();
  const kv = new FakeKVNamespace();
  const env = {
    DB: db,
    SESSIONS: kv,
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
  const repo = new UserRepository(env.DB);
  function client() {
    let cookie = '';
    return async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      const res = await app.request(path, { ...init, headers }, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return res;
    };
  }
  async function loginAs(email: string, roles: Role[]) {
    const u = await repo.create({
      email,
      password: await hashPassword('password123'),
      firstName: 'A',
      lastName: 'B',
      birthDate: '1990-01-01',
    });
    await repo.updateAccount(u.id, {
      firstName: 'A',
      lastName: 'B',
      birthDate: '1990-01-01',
      licenceNumber: null,
      categoryId: null,
      teamIds: [],
      roles,
    });
    const cli = client();
    await cli('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'password123' }),
    });
    return cli;
  }
  return { client, loginAs };
}

describe('requireAnyRole', () => {
  it('401 sans session', async () => {
    const h = harness();
    const res = await h.client()('/api/probe');
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'UNAUTHENTICATED', message: expect.any(String) },
    });
  });

  it('403 pour joueur seul et pour un compte sans rôle', async () => {
    const h = harness();
    expect(
      (await (await h.loginAs('j@x.fr', ['joueur']))('/api/probe')).status,
    ).toBe(403);
    expect((await (await h.loginAs('n@x.fr', []))('/api/probe')).status).toBe(
      403,
    );
  });

  it('200 pour coach seul, bureau-admin seul et cumul joueur+coach', async () => {
    const h = harness();
    expect(
      (await (await h.loginAs('c@x.fr', ['coach']))('/api/probe')).status,
    ).toBe(200);
    expect(
      (await (await h.loginAs('a@x.fr', ['bureau-admin']))('/api/probe'))
        .status,
    ).toBe(200);
    const res = await (
      await h.loginAs('jc@x.fr', ['joueur', 'coach'])
    )('/api/probe');
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: 'jc@x.fr' });
  });
});
