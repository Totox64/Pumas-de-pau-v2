import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP_ERROR_CODES } from '@pumas/shared-contracts';
import { createApp } from '../app';
import type { AppEnv } from '../bindings';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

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

/** Stubs HelloAsso: token, listing and the detail of one shop. */
function stubHelloAsso(forms: unknown[], tokenStatus = 200): void {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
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

describe('GET /api/public/shop (boutique publique)', () => {
  let env: AppEnv['Bindings'];

  beforeEach(() => {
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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('boutique ouverte, sans authentification : 200 et cache navigateur court', async () => {
    stubHelloAsso([LISTED]);

    const res = await createApp().request('/api/public/shop', {}, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await res.json()).toEqual({
      status: 'open',
      shop: {
        title: 'Maillots',
        url: SHOP_URL,
        widgetUrl: `${SHOP_URL}/widget`,
        salesEndAt: '2026-11-29T22:59:00.000Z',
      },
    });
  });

  it('aucune boutique : 200 avec { status: "closed" } exactement', async () => {
    stubHelloAsso([]);

    const res = await createApp().request('/api/public/shop', {}, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await res.json()).toEqual({ status: 'closed' });
  });

  it('non configuré : 503 SHOP_NOT_CONFIGURED', async () => {
    env = { ...env, HELLOASSO_CLIENT_ID: undefined };

    const res = await createApp().request('/api/public/shop', {}, env);

    expect(res.status).toBe(503);
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe(SHOP_ERROR_CODES.NOT_CONFIGURED);
    expect(body.error.message).toBe('La boutique n’est pas configurée.');
  });

  it('HelloAsso en échec : 502 sans corps HelloAsso ni secret', async () => {
    stubHelloAsso([], 500);

    const res = await createApp().request('/api/public/shop', {}, env);

    expect(res.status).toBe(502);
    const text = await res.text();
    const body = JSON.parse(text) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe(SHOP_ERROR_CODES.UPSTREAM_UNAVAILABLE);
    expect(body.error.message).toBe(
      'La boutique ne répond pas, réessayez plus tard.',
    );
    expect(text).not.toContain('corps-helloasso-interne');
    expect(text).not.toContain('secret');
  });

  it('pas de cache navigateur sur une erreur', async () => {
    stubHelloAsso([], 500);

    const res = await createApp().request('/api/public/shop', {}, env);

    expect(res.status).toBe(502);
    expect(res.headers.get('cache-control') ?? '').not.toContain('public');
  });
});
