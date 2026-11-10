import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { AppEnv } from '../bindings';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const SECRET = 'ha-secret-value';
const TOKEN = 'ha-token-value';
const BASE = 'https://www.helloasso.com/associations/pumas-de-pau/adhesions';

const listItem = (slug: string, title: string, host = 'www.helloasso.com') => ({
  formSlug: slug,
  title,
  state: 'Public',
  url: `https://${host}/associations/pumas-de-pau/adhesions/${slug}`,
  widgetFullUrl: `https://${host}/associations/pumas-de-pau/adhesions/${slug}/widget`,
  endDate: null,
});

describe('GET /api/public/registration (relais public HelloAsso)', () => {
  let env: AppEnv['Bindings'];
  let cache: FakeKVNamespace;
  let fetchMock: ReturnType<typeof vi.fn>;
  let list: unknown[];
  let detailStatus: Record<string, number>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  const run = () => createApp().request('/api/public/registration', {}, env);
  const urls = () => fetchMock.mock.calls.map((c) => String(c[0]));

  beforeEach(() => {
    cache = new FakeKVNamespace();
    env = {
      DB: new FakeD1Database(),
      SESSIONS: new FakeKVNamespace(),
      CACHE: cache,
      SESSION_SECRET: 'test-secret-please-change',
      HELLOASSO_CLIENT_ID: 'client-id',
      HELLOASSO_CLIENT_SECRET: SECRET,
      HELLOASSO_ORGANIZATION_SLUG: 'pumas-de-pau',
    } as unknown as AppEnv['Bindings'];
    list = [
      listItem('renew', 'Renouvellement'),
      listItem('new', 'Inscription'),
    ];
    detailStatus = {};
    fetchMock = vi.fn((url: string) => {
      if (url.endsWith('/oauth2/token')) {
        return Promise.resolve(jsonResponse({ access_token: TOKEN }));
      }
      if (url.includes('/forms?')) {
        return Promise.resolve(jsonResponse({ data: list }));
      }
      const slug = /Membership\/([^/]+)\/public/.exec(url)?.[1] ?? '';
      const status = detailStatus[slug] ?? 200;
      return Promise.resolve(
        status === 200
          ? jsonResponse({ saleStartDate: null, saleEndDate: null })
          : jsonResponse({ message: SECRET }, status),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('répond 200 sans authentification avec les formulaires ouverts', async () => {
    const res = await run();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    const body = (await res.json()) as {
      status: string;
      forms: { slug: string }[];
    };
    expect(body.status).toBe('open');
    expect(body.forms.map((f) => f.slug)).toEqual(['new', 'renew']);
    expect(urls().filter((u) => u.endsWith('/oauth2/token'))).toHaveLength(1);
    expect(urls().filter((u) => u.includes('/forms?'))).toHaveLength(1);
    expect(urls().filter((u) => u.includes('/public'))).toHaveLength(2);
    expect(BASE).toContain('helloasso');
  });

  it('répond closed sans clé forms quand aucun formulaire n’est ouvert', async () => {
    list = [];
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'closed' });
  });

  it('sert la deuxième requête depuis KV', async () => {
    await run();
    fetchMock.mockClear();
    const res = await run();
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(cache.keys()).toEqual(['registration:v1']);
  });

  it.each([
    ['identifiant', 'HELLOASSO_CLIENT_ID'],
    ['secret', 'HELLOASSO_CLIENT_SECRET'],
    ['slug', 'HELLOASSO_ORGANIZATION_SLUG'],
  ])('répond 503 quand %s manque', async (_label, key) => {
    env = { ...env, [key]: undefined } as unknown as AppEnv['Bindings'];
    const getSpy = vi.spyOn(cache, 'get');
    const res = await run();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: {
        code: 'REGISTRATION_NOT_CONFIGURED',
        message: 'Les inscriptions ne sont pas configurées.',
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('répond 502 sur un 401 au jeton, garde l’échec 3600 s et ne rappelle pas HelloAsso', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ message: SECRET }, 401)),
    );
    const putSpy = vi.spyOn(cache, 'put');
    const res = await run();
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { code: string } }).error).toEqual({
      code: 'REGISTRATION_UPSTREAM_UNAVAILABLE',
      message: 'HelloAsso ne répond pas, réessayez plus tard.',
    });
    expect(putSpy).toHaveBeenCalledWith('registration:v1', expect.any(String), {
      expirationTtl: 3600,
    });
    fetchMock.mockClear();
    const again = await run();
    expect(again.status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('répond 502 si un des deux détails échoue (500), TTL 300 s, aucun formulaire servi', async () => {
    detailStatus['renew'] = 500;
    const putSpy = vi.spyOn(cache, 'put');
    const res = await run();
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('Inscription');
    expect(putSpy).toHaveBeenCalledWith('registration:v1', expect.any(String), {
      expirationTtl: 300,
    });
  });

  it('répond 502 avec TTL 300 s quand la liste dépasse le délai', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('/oauth2/token')
        ? Promise.resolve(jsonResponse({ access_token: TOKEN }))
        : Promise.reject(new DOMException('timeout', 'TimeoutError')),
    );
    const putSpy = vi.spyOn(cache, 'put');
    const res = await run();
    expect(res.status).toBe(502);
    expect(putSpy).toHaveBeenCalledWith('registration:v1', expect.any(String), {
      expirationTtl: 300,
    });
  });

  it('répond 502 sans appeler HelloAsso quand la lecture KV lève', async () => {
    vi.spyOn(cache, 'get').mockRejectedValue(new Error('kv down'));
    const res = await run();
    expect(res.status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('répond 502 quand l’écriture KV lève', async () => {
    vi.spyOn(cache, 'put').mockRejectedValue(new Error('kv down'));
    const res = await run();
    expect(res.status).toBe(502);
  });

  it('traite une entrée KV illisible comme absente et la réécrit', async () => {
    await cache.put('registration:v1', 'oops');
    const res = await run();
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalled();
    const stored = JSON.parse((await cache.get('registration:v1')) as string);
    expect(stored.kind).toBe('ok');
  });

  it('suit l’hôte d’API sandbox et sert un widget sandbox', async () => {
    env = {
      ...env,
      HELLOASSO_API_BASE_URL: 'https://api.helloasso-sandbox.com',
    } as unknown as AppEnv['Bindings'];
    list = [listItem('new', 'Inscription', 'www.helloasso-sandbox.com')];
    const res = await run();
    expect(res.status).toBe(200);
    expect(
      urls().every((u) => u.startsWith('https://api.helloasso-sandbox.com')),
    ).toBe(true);
    const body = (await res.json()) as { forms: { widgetUrl: string }[] };
    expect(body.forms[0].widgetUrl).toContain('helloasso-sandbox.com');
  });

  it('ne divulgue ni secret, ni jeton, ni corps d’erreur HelloAsso', async () => {
    detailStatus['renew'] = 500;
    const res = await run();
    const text = await res.text();
    const logs = JSON.stringify(errorSpy.mock.calls);
    for (const leak of [SECRET, TOKEN]) {
      expect(text).not.toContain(leak);
      expect(logs).not.toContain(leak);
    }
  });
});
