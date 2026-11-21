import { afterEach, vi } from 'vitest';
import { UserRepository } from '../auth/users';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import {
  PASSWORD_RESET_LINK_TTL_MS,
  generateResetToken,
  hashResetToken,
} from '../auth/password-reset-token';
import { createApp } from '../app';
import { EffectiveDiplomas } from '../officials/effective-diplomas';
import { genererClesAbonnement, genererClesVapid } from '../testing/push-keys';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import type { AppEnv } from '../bindings';

/**
 * Integration tests of the auth endpoints through `app.request()` (DT-016),
 * with mocked D1/KV bindings. A minimal **cookie jar** replays the cookies
 * between requests to simulate a browser (signed session cookie).
 */
function harness() {
  const app = createApp();
  const env = {
    DB: new FakeD1Database(),
    SESSIONS: new FakeKVNamespace(),
    CACHE: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];

  // `register` schedules the board notification via `waitUntil` (DF-009):
  // fake ExecutionContext to capture the deferred tasks.
  const deferredTasks: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      deferredTasks.push(p);
    },
    passThroughOnException: () => undefined,
  } as unknown as ExecutionContext;

  let cookie = '';

  async function request(
    path: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    const res = await app.request(path, { ...init, headers }, env, ctx);
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return res;
  }

  return {
    env,
    ctx,
    request,
    deferred: () => deferredTasks,
    awaitDeferred: () => Promise.allSettled(deferredTasks),
    clearClientCookie: () => {
      cookie = '';
    },
  };
}

function json(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function register(
  h: ReturnType<typeof harness>,
  email: string,
  password = 'password123',
) {
  return h.request(
    '/api/auth/register',
    json({
      email,
      password,
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
    }),
  );
}

async function login(
  h: ReturnType<typeof harness>,
  email: string,
  password = 'password123',
) {
  return h.request('/api/auth/login', json({ email, password }));
}

describe('POST /auth/register (auto-inscription — DT-005 révisée)', () => {
  it('crée un compte sans rôle et renvoie 201', async () => {
    const h = harness();

    const res = await register(h, 'newbie@example.com');

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      user: { email: string; roles: string[]; firstName: string };
    };
    expect(body.user.email).toBe('newbie@example.com');
    expect(body.user.roles).toEqual([]);
    expect(body.user.firstName).toBe('Sophie');
    expect(body).not.toHaveProperty('user.password');
  });

  it('refuse une inscription sans identité (400 VALIDATION_ERROR)', async () => {
    const h = harness();
    const res = await h.request(
      '/api/auth/register',
      json({ email: 'a@x.fr', password: 'password123' }),
    );
    expect(res.status).toBe(400);
  });

  it('refuse une date de naissance impossible (400)', async () => {
    const h = harness();
    const res = await h.request(
      '/api/auth/register',
      json({
        email: 'a@x.fr',
        password: 'password123',
        firstName: 'A',
        lastName: 'B',
        birthDate: '2015-02-30',
      }),
    );
    expect(res.status).toBe(400);
  });

  it('refuse un email déjà utilisé (409 EMAIL_ALREADY_USED)', async () => {
    const h = harness();
    await register(h, 'dup@example.com');

    const res = await register(h, 'dup@example.com');

    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'EMAIL_ALREADY_USED', message: expect.any(String) },
    });
  });

  it('rejette un corps invalide (400 VALIDATION_ERROR)', async () => {
    const h = harness();

    const res = await h.request('/api/auth/register', json({ email: 'x' }));

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
    });
  });

  it('rejette un mot de passe trop court (400 VALIDATION_ERROR)', async () => {
    const h = harness();

    const res = await register(h, 'short@example.com', 'abc');

    expect(res.status).toBe(400);
  });

  it('ne renvoie jamais le hash ni le sel du mot de passe', async () => {
    const h = harness();

    const res = await register(h, 'privacy@example.com');
    const text = await res.text();

    expect(text).not.toContain('password_hash');
    expect(text).not.toContain('salt');
  });
});

describe('POST /auth/login', () => {
  it('connecte un compte valide, pose une session et renvoie 200', async () => {
    const h = harness();
    await register(h, 'user@example.com');

    const res = await login(h, 'user@example.com');

    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/pumas_session=/);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Secure/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
  });

  it('renvoie les diplômes effectifs (périmé exclu, date manquante gardée)', async () => {
    const h = harness();
    const created = (await (await register(h, 'dip@example.com')).json()) as {
      user: { id: string; diplomas: string[] };
    };
    expect(created.user.diplomas).toEqual([]);
    const db = h.env.DB as unknown as FakeD1Database;
    db.userDiplomas.push(
      {
        user_id: created.user.id,
        diploma: 'UC_REGLE',
        obtained_at: '2000-01-01',
      },
      { user_id: created.user.id, diploma: 'AJ', obtained_at: null },
    );

    const res = await login(h, 'dip@example.com');

    expect(
      ((await res.json()) as { user: { diplomas: string[] } }).user.diplomas,
    ).toEqual(['AJ']);
  });

  it('échec de lecture des durées de validité : ni session ni cookie', async () => {
    const h = harness();
    await register(h, 'fail@example.com');
    const sessions = h.env.SESSIONS as unknown as FakeKVNamespace;
    const before = sessions.size;
    const load = vi
      .spyOn(EffectiveDiplomas, 'load')
      .mockRejectedValueOnce(new Error('D1 indisponible'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await login(h, 'fail@example.com');

    load.mockRestore();
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(sessions.size).toBe(before);
  });

  it('rejette un mauvais mot de passe (401 INVALID_CREDENTIALS)', async () => {
    const h = harness();
    await register(h, 'user@example.com');

    const res = await login(h, 'user@example.com', 'wrong-password');

    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: expect.any(String) },
    });
  });

  it('rejette un email inconnu sans divulguer son inexistence (401 INVALID_CREDENTIALS)', async () => {
    const h = harness();

    const res = await login(h, 'ghost@example.com');

    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: expect.any(String) },
    });
  });
});

describe('GET /auth/me (protégé)', () => {
  it('refuse un visiteur non connecté (401) — invité à se connecter', async () => {
    const h = harness();

    const res = await h.request('/api/auth/me');

    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'UNAUTHENTICATED', message: expect.any(String) },
    });
  });

  it('renvoie le profil du membre connecté', async () => {
    const h = harness();
    await register(h, 'me@example.com');
    await login(h, 'me@example.com');

    const res = await h.request('/api/auth/me');

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      user: { email: string; roles: string[] };
    };
    expect(body.user.email).toBe('me@example.com');
    expect(body.user.roles).toEqual([]);
  });
});

describe('GET /auth/me — parent d’un enfant joueur', () => {
  async function parentWithKid(h: ReturnType<typeof harness>) {
    await register(h, 'me@example.com');
    await login(h, 'me@example.com');
    const db = h.env.DB as unknown as FakeD1Database;
    const parentId = db.users[0].id;
    await seedAccount(db, {
      id: 'kid',
      email: null,
      birthDate: yearsAgo(10),
      roles: ['joueur'],
    });
    seedLink(db, 'kid', parentId);
    return db;
  }
  const me = async (h: ReturnType<typeof harness>) =>
    (
      (await (await h.request('/api/auth/me')).json()) as {
        user: { parentOfPlayer: boolean };
      }
    ).user.parentOfPlayer;

  it('/auth/me signale le parent d’un enfant joueur', async () => {
    const h = harness();
    await register(h, 'solo@example.com');
    await login(h, 'solo@example.com');
    expect(await me(h)).toBe(false);

    const h2 = harness();
    await parentWithKid(h2);
    expect(await me(h2)).toBe(true);
  });

  it('/auth/login rend aussi le signal', async () => {
    const h = harness();
    await register(h, 'me@example.com');
    const db = h.env.DB as unknown as FakeD1Database;
    await seedAccount(db, {
      id: 'kid',
      email: null,
      birthDate: yearsAgo(10),
      roles: ['joueur'],
    });
    seedLink(db, 'kid', db.users[0].id);
    const res = await login(h, 'me@example.com');
    const body = (await res.json()) as { user: { parentOfPlayer: boolean } };
    expect(body.user.parentOfPlayer).toBe(true);
  });

  it('le signal suit le rôle de l’enfant sans reconnexion du parent', async () => {
    const h = harness();
    const db = await parentWithKid(h);
    expect(await me(h)).toBe(true);
    db.userRoles.length = 0;
    expect(await me(h)).toBe(false);
  });
});

describe('GET /auth/me — compte sans accès', () => {
  it('/auth/me répond 401 quand le compte de la session n’a plus d’accès', async () => {
    const h = harness();
    await register(h, 'me@example.com');
    await login(h, 'me@example.com');
    const row = (h.env.DB as unknown as FakeD1Database).users[0];
    row.email = null;
    row.password_hash = null;
    row.password_salt = null;
    row.password_iterations = null;

    const res = await h.request('/api/auth/me');

    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'UNAUTHENTICATED', message: expect.any(String) },
    });
  });
});

describe('POST /auth/logout', () => {
  it('détruit la session et empêche l’accès ultérieur (401)', async () => {
    const h = harness();
    await register(h, 'bye@example.com');
    await login(h, 'bye@example.com');

    const logout = await h.request('/api/auth/logout', { method: 'POST' });
    expect(logout.status).toBe(204);

    const res = await h.request('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('POST /auth/register — notification du bureau (DF-009)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('programme la notification hors du chemin de réponse, 201 inchangé', async () => {
    const h = harness();

    const res = await register(h, 'newbie@example.com');

    expect(res.status).toBe(201);
    expect(h.deferred()).toHaveLength(1);
    // No bureau-admin in this database: the task ends without error.
    await expect(h.awaitDeferred()).resolves.toEqual([
      { status: 'fulfilled', value: undefined },
    ]);
  });

  async function registerWithBirthDate(
    h: ReturnType<typeof harness>,
    birthDate: string,
  ) {
    const db = h.env.DB as unknown as FakeD1Database;
    const admin = await new UserRepository(h.env.DB).create({
      email: 'admin@example.com',
      password: { hash: 'h', salt: 's', iterations: 100 },
      firstName: 'Marie',
      lastName: 'Laborde',
      birthDate: '1979-05-19',
    });
    db.userRoles.push({ user_id: admin.id, role: 'bureau-admin' });
    // The push service is down: deliveries stay queued in the outbox (DT-043),
    // which is what these tests observe.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 503 })),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const vapid = await genererClesVapid();
    Object.assign(h.env, {
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: 'mailto:test@example.com',
    });
    db.pushSubscriptions.push({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
      user_id: admin.id,
      ...(await genererClesAbonnement()),
      created_at: '2026-01-01T00:00:00.000Z',
    });
    const body = {
      email: 'minor@example.com',
      password: 'password123',
      firstName: 'Zoé',
      lastName: 'Etcheverry',
      birthDate,
    };
    const res = await h.request('/api/auth/register', json(body));
    await h.awaitDeferred();
    return { res, body, db };
  }
  const outboxTypes = (db: FakeD1Database) =>
    db.pushOutbox.map((r) => (JSON.parse(r.payload) as { type: string }).type);
  const minorBirthDate = () => `${new Date().getFullYear() - 12}-03-14`;

  it('l’inscription d’un mineur envoie les deux notifications', async () => {
    const h = harness();
    const { res, db } = await registerWithBirthDate(h, minorBirthDate());

    expect(res.status).toBe(201);
    expect(h.deferred()).toHaveLength(2);
    expect(outboxTypes(db).sort()).toEqual([
      'mineur-sans-parent',
      'nouveau-compte',
    ]);
  });

  it('l’inscription d’un majeur n’envoie que la première', async () => {
    const h = harness();
    const { res, db } = await registerWithBirthDate(h, '1987-07-02');

    expect(res.status).toBe(201);
    expect(h.deferred()).toHaveLength(1);
    expect(outboxTypes(db)).toEqual(['nouveau-compte']);
  });

  it('la charge utile ne porte ni prénom, ni nom, ni email, ni âge', async () => {
    const h = harness();
    const { body, db } = await registerWithBirthDate(h, minorBirthDate());

    expect(db.pushOutbox).toHaveLength(2);
    for (const row of db.pushOutbox) {
      for (const value of [
        body.firstName,
        body.lastName,
        body.email,
        body.birthDate,
        '12',
      ]) {
        expect(row.payload).not.toContain(value);
      }
    }
  });

  it('ne programme rien quand l’inscription est refusée (409 email déjà pris, 400 corps invalide)', async () => {
    const h = harness();
    await register(h, 'newbie@example.com');
    const countBefore = h.deferred().length;

    expect((await register(h, 'newbie@example.com')).status).toBe(409);
    expect(
      (await h.request('/api/auth/register', json({ email: 'x' }))).status,
    ).toBe(400);

    expect(h.deferred()).toHaveLength(countBefore);
  });

  it('sans ExecutionContext : 201 quand même, pas de 500 après création', async () => {
    const h = harness();

    // No 4th argument: Hono's `executionCtx` getter throws.
    const res = await createApp().request(
      '/api/auth/register',
      json({
        email: 'sans-ctx@example.com',
        password: 'password123',
        firstName: 'Sophie',
        lastName: 'Bidegain',
        birthDate: '1987-07-02',
      }),
      h.env,
    );

    expect(res.status).toBe(201);
  });
});

describe('POST /auth/login — annulation de la réinitialisation (DF-020)', () => {
  const seedReset = async (
    h: ReturnType<typeof harness>,
    email: string,
  ): Promise<string> => {
    const db = h.env.DB;
    const user = await new UserRepository(db).findByEmail(email);
    if (!user) throw new Error('missing user');
    const resets = new PasswordResetRepository(db);
    const token = generateResetToken();
    const now = Date.now();
    await resets.createLink({
      userId: user.id,
      tokenHash: await hashResetToken(token),
      now: new Date(now).toISOString(),
      expiresAt: new Date(now + PASSWORD_RESET_LINK_TTL_MS).toISOString(),
    });
    await resets.recordRequest(email, new Date(now).toISOString());
    return token;
  };
  const rows = (h: ReturnType<typeof harness>) =>
    h.env.DB as unknown as FakeD1Database;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('connexion réussie : demande et lien du compte supprimés, jeton invalide', async () => {
    const h = harness();
    await register(h, 'sophie@example.com');
    const token = await seedReset(h, 'sophie@example.com');

    expect((await login(h, 'sophie@example.com')).status).toBe(200);

    expect(rows(h).passwordResetRequests).toHaveLength(0);
    expect(rows(h).passwordResetLinks).toHaveLength(0);
    const check = await h.request(
      '/api/auth/password-reset/check',
      json({ token }),
    );
    expect(await check.json()).toMatchObject({
      error: { code: 'RESET_LINK_INVALID' },
    });
  });

  it('connexion échouée (mauvais mot de passe) : demande et lien intacts', async () => {
    const h = harness();
    await register(h, 'sophie@example.com');
    await seedReset(h, 'sophie@example.com');

    expect((await login(h, 'sophie@example.com', 'faux-mdp-1')).status).toBe(
      401,
    );

    expect(rows(h).passwordResetRequests).toHaveLength(1);
    expect(rows(h).passwordResetLinks).toHaveLength(1);
  });

  it('connexion réussie d’un compte : demande et lien d’un autre compte intacts', async () => {
    const h = harness();
    await register(h, 'sophie@example.com');
    await register(h, 'autre@example.com');
    await seedReset(h, 'autre@example.com');

    expect((await login(h, 'sophie@example.com')).status).toBe(200);

    expect(rows(h).passwordResetRequests).toHaveLength(1);
    expect(rows(h).passwordResetLinks).toHaveLength(1);
  });

  it('nettoyage en échec : pas de 200, aucun cookie, aucune session en KV', async () => {
    const h = harness();
    await register(h, 'sophie@example.com');
    vi.spyOn(
      PasswordResetRepository.prototype,
      'clearForUser',
    ).mockRejectedValue(new Error('D1 indisponible'));

    const res = await login(h, 'sophie@example.com');

    expect(res.status).not.toBe(200);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect((h.env.SESSIONS as unknown as FakeKVNamespace).size).toBe(0);
  });
});
