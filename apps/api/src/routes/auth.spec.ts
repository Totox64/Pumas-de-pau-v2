import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';

/**
 * Tests d'intégration des endpoints d'auth via `app.request()` (DT-016), avec
 * bindings D1/KV mockés. Un **cookie jar** minimal rejoue les cookies entre
 * requêtes pour simuler un navigateur (session cookie signé).
 */
function harness() {
  const app = createApp();
  const env = {
    DB: new FakeD1Database(),
    SESSIONS: new FakeKVNamespace(),
    CACHE: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];

  // `register` programme la notification du bureau via `waitUntil` (DF-009) :
  // ExecutionContext factice pour capturer les tâches différées.
  const differes: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      differes.push(p);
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
    differes: () => differes,
    attendreDifferes: () => Promise.allSettled(differes),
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
  it('programme la notification hors du chemin de réponse, 201 inchangé', async () => {
    const h = harness();

    const res = await register(h, 'newbie@example.com');

    expect(res.status).toBe(201);
    expect(h.differes()).toHaveLength(1);
    // Aucun bureau-admin dans cette base : la tâche se termine sans erreur.
    await expect(h.attendreDifferes()).resolves.toEqual([
      { status: 'fulfilled', value: undefined },
    ]);
  });

  it('ne programme rien quand l’inscription est refusée (409 email déjà pris, 400 corps invalide)', async () => {
    const h = harness();
    await register(h, 'newbie@example.com');
    const avant = h.differes().length;

    expect((await register(h, 'newbie@example.com')).status).toBe(409);
    expect(
      (await h.request('/api/auth/register', json({ email: 'x' }))).status,
    ).toBe(400);

    expect(h.differes()).toHaveLength(avant);
  });

  it('sans ExecutionContext : le compte créé n’est pas perdu (connexion possible)', async () => {
    const h = harness();
    const env = h.env;
    const corps = {
      email: 'sans-ctx@example.com',
      password: 'password123',
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
    };
    const app = createApp();

    // Pas de 4e argument : le getter `executionCtx` de Hono lève dans le
    // handler. Cette erreur d'infrastructure ne peut pas être « avalée » (pas
    // de contexte = pas de waitUntil) : on n'asserte donc pas le statut de
    // cette réponse, seulement que le compte a bien été créé avant.
    await Promise.resolve(app.request('/api/auth/register', json(corps), env));

    const res = await app.request(
      '/api/auth/login',
      json({ email: corps.email, password: corps.password }),
      env,
      h.ctx,
    );
    expect(res.status).toBe(200);
  });
});
