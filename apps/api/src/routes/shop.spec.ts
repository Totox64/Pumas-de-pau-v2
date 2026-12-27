import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_ERROR_CODES,
  ROLES,
  SHOP_ERROR_CODES,
  type Role,
} from '@pumas/shared-contracts';
import { createApp } from '../app';
import { hashPassword } from '../auth/password';
import { UserRepository } from '../auth/users';
import type { AppEnv } from '../bindings';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const URL = 'https://app.pumas.test/api/shop';
/** Frozen clock: the stubbed shop closes on 2026-11-29, after this instant. */
const NOW = new Date('2026-11-10T12:00:00Z');
const SHOP_URL =
  'https://www.helloasso.com/associations/pumas-de-pau/boutiques/maillots';
const LISTED = {
  formSlug: 'maillots',
  title: 'Maillots',
  state: 'Public',
  url: SHOP_URL,
  widgetFullUrl: `${SHOP_URL}/widget`,
  meta: { createdAt: '2026-10-01T10:00:00+02:00' },
};

describe('GET /api/shop (boutique de l’espace club)', () => {
  let env: AppEnv['Bindings'];
  let fetchMock: ReturnType<typeof vi.fn>;

  /** Stubs HelloAsso: token, listing and the detail of one shop. */
  function stubHelloAsso(forms: unknown[], tokenStatus = 200): void {
    fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/oauth2/token')) {
        return Promise.resolve(
          tokenStatus === 200
            ? jsonResponse({ access_token: 'jeton-tres-secret' })
            : jsonResponse({ error: 'corps-helloasso-interne' }, tokenStatus),
        );
      }
      if (url.includes('/forms?')) {
        return Promise.resolve(jsonResponse({ data: forms }));
      }
      return Promise.resolve(
        jsonResponse({ saleEndDate: '2026-11-29T23:59:00+01:00' }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  function client() {
    let cookie = '';
    return async (path: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      const res = await createApp().request(path, { ...init, headers }, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return res;
    };
  }

  async function loginAs(email: string, roles: Role[]) {
    const repo = new UserRepository(env.DB);
    const created = await repo.create({
      email,
      password: await hashPassword('password123'),
      firstName: 'T',
      lastName: 'Test',
      birthDate: '1990-01-01',
    });
    await repo.updateAccount(created.id, {
      firstName: 'T',
      lastName: 'Test',
      birthDate: '1990-01-01',
      licenceNumber: null,
      teamIds: [],
      playedTeamIds: [],
      roles,
    });
    const cli = client();
    await cli('https://app.pumas.test/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'password123' }),
    });
    return cli;
  }

  async function errorOf(res: Response) {
    const text = await res.text();
    return {
      text,
      ...(JSON.parse(text) as { error: { code: string; message: string } }),
    };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    env = {
      DB: new FakeD1Database(),
      SESSIONS: new FakeKVNamespace(),
      CACHE: new FakeKVNamespace(),
      SESSION_SECRET: 'test-secret-please-change',
      HELLOASSO_CLIENT_ID: 'id',
      HELLOASSO_CLIENT_SECRET: 'secret',
      HELLOASSO_ORGANIZATION_SLUG: 'pumas-de-pau',
    } as unknown as AppEnv['Bindings'];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(ROLES)(
    'un compte %s : 200, boutique ouverte, no-store',
    async (role) => {
      const cli = await loginAs(`${role}@example.com`, [role]);
      stubHelloAsso([LISTED]);

      const res = await cli(URL);

      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({
        status: 'open',
        shop: {
          title: 'Maillots',
          url: SHOP_URL,
          widgetUrl: `${SHOP_URL}/widget`,
          salesEndAt: '2026-11-29T22:59:00.000Z',
        },
      });
    },
  );

  it('sans session : 401, no-store, HelloAsso jamais appelé', async () => {
    stubHelloAsso([LISTED]);

    const res = await client()(URL);

    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await errorOf(res)).error.code).toBe(
      AUTH_ERROR_CODES.UNAUTHENTICATED,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await env.CACHE.get('shop:v1')).toBeNull();
  });

  it('cookie de session altéré : 401, HelloAsso jamais appelé', async () => {
    stubHelloAsso([LISTED]);

    const res = await createApp().request(
      URL,
      { headers: { cookie: 'pumas_session=forge.signature' } },
      env,
    );

    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await errorOf(res)).error.code).toBe(
      AUTH_ERROR_CODES.UNAUTHENTICATED,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('session expirée (cookie bien signé, session disparue) : 401, HelloAsso jamais appelé', async () => {
    await loginAs('expire@example.com', ['coach']);
    const login = await createApp().request(
      'https://app.pumas.test/api/auth/login',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'expire@example.com',
          password: 'password123',
        }),
      },
      env,
    );
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    await createApp().request(
      'https://app.pumas.test/api/auth/logout',
      { method: 'POST', headers: { cookie } },
      env,
    );
    stubHelloAsso([LISTED]);

    const res = await createApp().request(URL, { headers: { cookie } }, env);

    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await errorOf(res)).error.code).toBe(
      AUTH_ERROR_CODES.UNAUTHENTICATED,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('compte sans rôle : 403, no-store, HelloAsso jamais appelé', async () => {
    const cli = await loginAs('sans-role@example.com', []);
    stubHelloAsso([LISTED]);

    const res = await cli(URL);

    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await errorOf(res)).error.code).toBe(AUTH_ERROR_CODES.FORBIDDEN);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('aucune boutique : 200 avec { status: "closed" } exactement', async () => {
    const cli = await loginAs('coach@example.com', ['coach']);
    stubHelloAsso([]);

    const res = await cli(URL);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ status: 'closed' });
  });

  it('non configuré : 503 SHOP_NOT_CONFIGURED, no-store', async () => {
    const cli = await loginAs('coach@example.com', ['coach']);
    env = { ...env, HELLOASSO_CLIENT_ID: undefined };

    const res = await cli(URL);

    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { error } = await errorOf(res);
    expect(error.code).toBe(SHOP_ERROR_CODES.NOT_CONFIGURED);
    expect(error.message).toBe('La boutique n’est pas configurée.');
  });

  it('HelloAsso en échec : 502 sans corps HelloAsso ni secret, no-store', async () => {
    const cli = await loginAs('coach@example.com', ['coach']);
    stubHelloAsso([], 500);

    const res = await cli(URL);

    expect(res.status).toBe(502);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { text, error } = await errorOf(res);
    expect(error.code).toBe(SHOP_ERROR_CODES.UPSTREAM_UNAVAILABLE);
    expect(error.message).toBe(
      'La boutique ne répond pas, réessayez plus tard.',
    );
    expect(text).not.toContain('corps-helloasso-interne');
    expect(text).not.toContain('secret');
  });

  it('l’ancienne adresse /api/public/shop répond 404, même connecté', async () => {
    const cli = await loginAs('coach@example.com', ['coach']);
    stubHelloAsso([LISTED]);

    const res = await cli('https://app.pumas.test/api/public/shop');

    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
