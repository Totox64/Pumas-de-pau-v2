import { Hono } from 'hono';
import { setSignedCookie } from 'hono/cookie';
import type { AppEnv } from '../bindings';
import { requireAuth, requireRole } from './auth';
import { createSession } from '../auth/session';
import { SESSION_COOKIE as COOKIE_NAME } from '../auth/cookies';
import { FakeKVNamespace } from '../testing/fake-bindings';
import type { UserRecord } from '../auth/users';
import type { Role } from '@pumas/shared-contracts';

const SECRET = 'test-secret-please-change';

function userWithRoles(roles: Role[]): UserRecord {
  return {
    id: `user-${roles.join('+') || 'none'}`, email: 'x@example.com',
    firstName: 'X', lastName: 'Y', birthDate: '1990-01-01', licenceNumber: null, categoryId: null,
    roles, teamIds: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    password: { hash: 'h', salt: 's', iterations: 100 },
  };
}

/**
 * Monte une app de test avec une route protégée par `guard`, et fabrique un
 * cookie signé valide pour une session KV donnée.
 */
function appWith(
  guard: ReturnType<typeof requireRole> | typeof requireAuth,
  kv: FakeKVNamespace
) {
  const app = new Hono<AppEnv>();
  const env = { SESSIONS: kv, SESSION_SECRET: SECRET } as unknown as AppEnv['Bindings'];

  // Petit utilitaire de route pour forger un cookie signé (émule un login).
  app.post('/__login', async (c) => {
    const sessionId = c.req.query('sid') ?? '';
    await setSignedCookie(c, COOKIE_NAME, sessionId, SECRET);
    return c.body(null, 204);
  });

  app.get('/protected', guard, (c) => c.json({ roles: c.get('session').roles }));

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
      userWithRoles(['joueur'])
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
      userWithRoles(['coach'])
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
    const sid = await createSession(kv as unknown as KVNamespace, userWithRoles(['bureau-admin']));
    const res = await request('/protected', { headers: { cookie: await signedCookieFor(sid) } });
    expect(res.status).toBe(403);
  });

  it('requireAuth accepte un compte sans aucun rôle', async () => {
    const kv = new FakeKVNamespace();
    const { request } = appWith(requireAuth, kv);
    const sid = await createSession(kv as unknown as KVNamespace, userWithRoles([]));
    const res = await request('/protected', { headers: { cookie: await signedCookieFor(sid) } });
    expect(res.status).toBe(200);
  });

  it('refuse (401) un cookie non signé / falsifié', async () => {
    const kv = new FakeKVNamespace();
    const sessionId = await createSession(
      kv as unknown as KVNamespace,
      userWithRoles(['joueur'])
    );
    const { request } = appWith(requireAuth, kv);

    // Cookie posant l'identifiant en clair, sans signature valide.
    const res = await request('/protected', {
      headers: { cookie: `${COOKIE_NAME}=${sessionId}` },
    });

    expect(res.status).toBe(401);
  });
});
