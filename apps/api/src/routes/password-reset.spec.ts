import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import {
  PASSWORD_RESET_LINK_TTL_MS,
  generateResetToken,
  hashResetToken,
} from '../auth/password-reset-token';
import { hashPassword } from '../auth/password';
import { notifyBoardOfPasswordResetRequest } from '../auth/password-reset-notification';

vi.mock('../auth/password-reset-notification', () => ({
  notifyBoardOfPasswordResetRequest: vi.fn(() => Promise.resolve()),
}));

vi.mock('../auth/password', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auth/password')>();
  return { ...actual, hashPassword: vi.fn(actual.hashPassword) };
});

const EMAIL = 'sophie.bidegain@gmail.com';

function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const env = {
    DB: db,
    SESSIONS: new FakeKVNamespace(),
    CACHE: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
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

  async function createAccount(
    email = EMAIL,
    password = 'old-password-1',
  ): Promise<string> {
    const user = await new UserRepository(db as unknown as D1Database).create({
      email,
      password: await hashPassword(password),
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
    });
    return user.id;
  }

  async function seedLink(
    userId: string,
    { expiresInMs = PASSWORD_RESET_LINK_TTL_MS } = {},
  ): Promise<string> {
    const token = generateResetToken();
    const now = Date.now();
    await new PasswordResetRepository(db as unknown as D1Database).createLink({
      userId,
      tokenHash: await hashResetToken(token),
      now: new Date(now).toISOString(),
      expiresAt: new Date(now + expiresInMs).toISOString(),
      createdBy: userId,
    });
    return token;
  }

  return {
    db,
    request,
    createAccount,
    seedLink,
    awaitDeferred: () => Promise.allSettled(deferredTasks),
  };
}

function post(path: string, body: unknown, h: ReturnType<typeof harness>) {
  return h.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const request = (h: ReturnType<typeof harness>, body: unknown) =>
  post('/api/auth/password-reset/request', body, h);
const check = (h: ReturnType<typeof harness>, body: unknown) =>
  post('/api/auth/password-reset/check', body, h);
const reset = (h: ReturnType<typeof harness>, body: unknown) =>
  post('/api/auth/password-reset', body, h);
const login = (h: ReturnType<typeof harness>, password: string) =>
  post('/api/auth/login', { email: EMAIL, password }, h);

afterEach(() => {
  vi.mocked(notifyBoardOfPasswordResetRequest).mockClear();
  vi.restoreAllMocks();
});

describe('POST /auth/password-reset/request (DF-020)', () => {
  it('e-mail connu : 202 sans corps, demande enregistrée, notification déposée', async () => {
    const h = harness();
    await h.createAccount();

    const res = await request(h, { email: EMAIL });
    await h.awaitDeferred();

    expect(res.status).toBe(202);
    expect(await res.text()).toBe('');
    expect(h.db.passwordResetRequests).toHaveLength(1);
    expect(notifyBoardOfPasswordResetRequest).toHaveBeenCalledTimes(1);
  });

  it('e-mail inconnu : 202 sans corps, rien enregistré, aucune notification', async () => {
    const h = harness();

    const res = await request(h, { email: 'inconnu@example.com' });
    await h.awaitDeferred();

    expect(res.status).toBe(202);
    expect(await res.text()).toBe('');
    expect(h.db.passwordResetRequests).toHaveLength(0);
    expect(notifyBoardOfPasswordResetRequest).not.toHaveBeenCalled();
  });

  it('compte connu et inconnu : mêmes statut, corps et en-têtes no-store', async () => {
    const h = harness();
    await h.createAccount();

    const known = await request(h, { email: EMAIL });
    const unknown = await request(h, { email: 'inconnu@example.com' });

    expect(known.status).toBe(unknown.status);
    expect(await known.text()).toBe(await unknown.text());
    expect(known.headers.get('cache-control')).toBe('no-store');
    expect(unknown.headers.get('cache-control')).toBe('no-store');
  });

  it('normalise l’e-mail saisi (majuscules, espaces) comme la connexion', async () => {
    const h = harness();
    await h.createAccount();

    const res = await request(h, { email: '  Sophie.Bidegain@Gmail.com ' });

    expect(res.status).toBe(202);
    expect(h.db.passwordResetRequests).toHaveLength(1);
  });

  it.each([
    ['e-mail absent', {}],
    ['e-mail mal formé', { email: 'pas-un-email' }],
    ['e-mail non texte', { email: 42 }],
  ])('%s : 400 VALIDATION_ERROR', async (_label, body) => {
    const h = harness();

    const res = await request(h, body);

    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'Email requis.' },
    });
  });

  it('corps non JSON : 400 VALIDATION_ERROR', async () => {
    const h = harness();

    const res = await h.request('/api/auth/password-reset/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'pas du json',
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });
});

describe('POST /auth/password-reset/check (DF-020)', () => {
  it('jeton valable : 200 avec l’e-mail du compte, no-store', async () => {
    const h = harness();
    const token = await h.seedLink(await h.createAccount());

    const res = await check(h, { token });

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ email: EMAIL });
  });

  it('jeton inconnu, expiré, consommé ou remplacé : même 400 RESET_LINK_INVALID', async () => {
    const h = harness();
    const userId = await h.createAccount();

    const unknown = generateResetToken();
    const consumed = await h.seedLink(userId);
    await reset(h, { token: consumed, newPassword: 'nouveau-mdp-1' });
    const replaced = await h.seedLink(userId);
    await h.seedLink(userId);
    // Last seeding step: nothing purges it afterwards.
    const otherUserId = await h.createAccount('autre@example.com');
    const expired = await h.seedLink(otherUserId, { expiresInMs: -1000 });
    expect(h.db.passwordResetLinks.some((l) => l.user_id === otherUserId)).toBe(
      true,
    );

    const responses = await Promise.all(
      [unknown, expired, consumed, replaced].map((token) =>
        check(h, { token }),
      ),
    );

    const bodies: unknown[] = [];
    for (const res of responses) {
      expect(res.status).toBe(400);
      expect(res.headers.get('cache-control')).toBe('no-store');
      bodies.push(await res.json());
    }
    expect(bodies[0]).toEqual({
      error: {
        code: 'RESET_LINK_INVALID',
        message: 'Lien de réinitialisation non valable.',
      },
    });
    for (const body of bodies) expect(body).toEqual(bodies[0]);
  });

  it.each([
    ['espace en fin', (t: string) => t + ' '],
    ['retour à la ligne en fin', (t: string) => t + '\n'],
    ['42 caractères', (t: string) => t.slice(0, 42)],
    ['caractère hors alphabet', (t: string) => 'a+b' + t.slice(3)],
    ['nombre', () => 12345],
    ['absent', () => undefined],
    ['chaîne vide', () => ''],
  ])(
    'jeton abîmé (%s) : 400 RESET_LINK_INVALID sans requête D1',
    async (_label, damage) => {
      const h = harness();
      const token = await h.seedLink(await h.createAccount());
      const spy = vi.spyOn(PasswordResetRepository.prototype, 'findValidLink');

      const res = await check(h, { token: damage(token) });

      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({
        error: { code: 'RESET_LINK_INVALID' },
      });
      expect(spy).not.toHaveBeenCalled();
    },
  );
});

describe('POST /auth/password-reset (DF-020)', () => {
  it('jeton valable : 204 sans cookie, nouveau mot de passe actif, ancien refusé', async () => {
    const h = harness();
    const token = await h.seedLink(await h.createAccount());

    const res = await reset(h, { token, newPassword: 'nouveau-mdp-1' });

    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await login(h, 'nouveau-mdp-1')).status).toBe(200);
    expect((await login(h, 'old-password-1')).status).toBe(401);
  });

  it('une session ouverte avant la réinitialisation reçoit 401', async () => {
    const h = harness();
    const userId = await h.createAccount();
    expect((await login(h, 'old-password-1')).status).toBe(200);
    expect((await h.request('/api/auth/me')).status).toBe(200);
    const token = await h.seedLink(userId);

    await reset(h, { token, newPassword: 'nouveau-mdp-1' });

    expect((await h.request('/api/auth/me')).status).toBe(401);
  });

  it('le même jeton rejoué : 400 RESET_LINK_INVALID', async () => {
    const h = harness();
    const token = await h.seedLink(await h.createAccount());
    await reset(h, { token, newPassword: 'nouveau-mdp-1' });

    const res = await reset(h, { token, newPassword: 'autre-mdp-2' });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: 'RESET_LINK_INVALID' },
    });
  });

  it('mot de passe de 7 caractères : 400 VALIDATION_ERROR, lien toujours valable', async () => {
    const h = harness();
    const token = await h.seedLink(await h.createAccount());

    const res = await reset(h, { token, newPassword: '1234567' });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Le mot de passe doit contenir au moins 8 caractères.',
      },
    });
    expect((await check(h, { token })).status).toBe(200);
  });

  it('jeton abîmé (espace en fin) : 400 RESET_LINK_INVALID sans requête D1', async () => {
    const h = harness();
    const token = await h.seedLink(await h.createAccount());
    const spy = vi.spyOn(PasswordResetRepository.prototype, 'findValidLink');

    const res = await reset(h, {
      token: token + ' ',
      newPassword: 'nouveau-mdp-1',
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: 'RESET_LINK_INVALID' },
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('mot de passe de 8 caractères accepté', async () => {
    const h = harness();
    const token = await h.seedLink(await h.createAccount());

    expect((await reset(h, { token, newPassword: '12345678' })).status).toBe(
      204,
    );
  });

  it('jeton non valable avec mot de passe correct : 400 RESET_LINK_INVALID, aucune dérivation', async () => {
    const h = harness();
    await h.createAccount();
    vi.mocked(hashPassword).mockClear();

    const res = await reset(h, {
      token: generateResetToken(),
      newPassword: 'nouveau-mdp-1',
    });
    expect(hashPassword).not.toHaveBeenCalled();

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: 'RESET_LINK_INVALID' },
    });
  });

  it('deux requêtes simultanées avec le même jeton : un seul 204, seul son mot de passe ouvre une session', async () => {
    const h = harness();
    const token = await h.seedLink(await h.createAccount());

    const [a, b] = await Promise.all([
      reset(h, { token, newPassword: 'mdp-numero-un' }),
      reset(h, { token, newPassword: 'mdp-numero-deux' }),
    ]);

    expect([a.status, b.status].sort()).toEqual([204, 400]);
    const winner = a.status === 204 ? 'mdp-numero-un' : 'mdp-numero-deux';
    const loser = a.status === 204 ? 'mdp-numero-deux' : 'mdp-numero-un';
    expect((await login(h, winner)).status).toBe(200);
    expect((await login(h, loser)).status).toBe(401);
  });
});
