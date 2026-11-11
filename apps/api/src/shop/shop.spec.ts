import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import { FakeKVNamespace } from '../testing/fake-bindings';
import {
  loadShop,
  resetShopBreakerForTests,
  SHOP_CACHE_KEY,
  SHOP_CACHE_TTL_SECONDS,
  SHOP_FAILURE_TTL_SECONDS,
} from './shop';

const NOW = new Date('2026-11-10T12:00:00Z');
const TOKEN = 'jeton-tres-secret';
const SANDBOX_BASE = 'https://api.helloasso-sandbox.com';

type Json = Record<string, unknown>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A listed form, as HelloAsso sends it. */
function listed(slug: string, extra: Json = {}): Json {
  const url = `https://www.helloasso.com/associations/pumas-de-pau/boutiques/${slug}`;
  return {
    formSlug: slug,
    title: `Boutique ${slug}`,
    state: 'Public',
    url,
    widgetFullUrl: `${url}/widget`,
    meta: { createdAt: '2026-10-01T10:00:00+02:00' },
    ...extra,
  };
}

interface Scenario {
  forms: Json[];
  /** Detail by slug: a body, or a status code for a refusal. */
  details: Record<string, Json | number>;
  token?: Response;
}

/** Answers the token, the listing and the details; records every call. */
function helloAssoFetch(scenario: Scenario) {
  const calls: string[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/oauth2/token')) {
      return Promise.resolve(
        scenario.token ?? jsonResponse({ access_token: TOKEN }),
      );
    }
    if (url.includes('/forms?')) {
      return Promise.resolve(jsonResponse({ data: scenario.forms }));
    }
    const slug = /\/forms\/Shop\/([^/]+)\/public$/.exec(url)?.[1];
    const detail = slug === undefined ? undefined : scenario.details[slug];
    if (typeof detail === 'number') {
      return Promise.resolve(jsonResponse({}, detail));
    }
    if (detail !== undefined) return Promise.resolve(jsonResponse(detail));
    return Promise.resolve(jsonResponse({}, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
  const detailsRead = (): string[] =>
    calls.filter((url) => url.endsWith('/public'));
  return { fetchMock, calls, detailsRead };
}

function makeEnv(extra: Partial<Record<string, string>> = {}) {
  const kv = new FakeKVNamespace();
  const put = vi.spyOn(kv, 'put');
  const env = {
    CACHE: kv,
    HELLOASSO_CLIENT_ID: 'id',
    HELLOASSO_CLIENT_SECRET: 'secret',
    HELLOASSO_ORGANIZATION_SLUG: 'pumas-de-pau',
    ...extra,
  } as unknown as Bindings;
  return { env, kv, put };
}

function ttlOfLastPut(put: ReturnType<typeof makeEnv>['put']): unknown {
  const call = put.mock.calls.at(-1);
  return (call?.[2] as { expirationTtl?: number } | undefined)?.expirationTtl;
}

const OPEN_DETAIL = { saleEndDate: '2026-11-29T23:59:00+01:00' };

describe('loadShop (boutique HelloAsso en cours, cache KV)', () => {
  let errors: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetShopBreakerForTests();
    errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('non configuré : ni fetch ni lecture KV', async () => {
    const { fetchMock } = helloAssoFetch({ forms: [], details: {} });
    const { env, kv } = makeEnv({ HELLOASSO_CLIENT_ID: undefined });
    const get = vi.spyOn(kv, 'get');

    expect(await loadShop(env, NOW)).toEqual({ kind: 'not-configured' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('aucune boutique publique : fermée, gardée 3600 s', async () => {
    helloAssoFetch({ forms: [], details: {} });
    const { env, put } = makeEnv();

    expect(await loadShop(env, NOW)).toEqual({
      kind: 'ok',
      body: { status: 'closed' },
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect(ttlOfLastPut(put)).toBe(3600);
  });

  it('signale une page de 20 boutiques pleine : la plus récente peut manquer', async () => {
    const forms = Array.from({ length: 20 }, (_, i) =>
      listed(`b${String(i).padStart(2, '0')}`),
    );
    helloAssoFetch({ forms, details: { b00: OPEN_DETAIL } });
    const { env } = makeEnv();

    await loadShop(env, NOW);

    expect(errors).toHaveBeenCalledWith(
      'shop: page de 20 boutiques pleine, la plus récente peut manquer',
    );
  });

  it('ne signale rien sous 20 boutiques', async () => {
    helloAssoFetch({ forms: [listed('a')], details: { a: OPEN_DETAIL } });
    const { env } = makeEnv();

    await loadShop(env, NOW);

    expect(errors).not.toHaveBeenCalled();
  });

  it('une boutique ouverte : titre, urls et fin des ventes, rien d’autre', async () => {
    helloAssoFetch({
      forms: [listed('maillots')],
      details: { maillots: OPEN_DETAIL },
    });
    const { env } = makeEnv();
    const base =
      'https://www.helloasso.com/associations/pumas-de-pau/boutiques/maillots';

    expect(await loadShop(env, NOW)).toEqual({
      kind: 'ok',
      body: {
        status: 'open',
        shop: {
          title: 'Boutique maillots',
          url: base,
          widgetUrl: `${base}/widget`,
          salesEndAt: '2026-11-29T22:59:00.000Z',
        },
      },
    });
  });

  it('sans saleEndDate : pas de salesEndAt, même si endDate est présent', async () => {
    helloAssoFetch({
      forms: [listed('maillots', { endDate: '2027-06-30T23:59:00+02:00' })],
      details: { maillots: {} },
    });
    const { env, put } = makeEnv();

    const result = await loadShop(env, NOW);

    expect(result).toMatchObject({ kind: 'ok', body: { status: 'open' } });
    const shop = (result as unknown as { body: { shop: Json } }).body.shop;
    expect(Object.keys(shop).sort()).toEqual(['title', 'url', 'widgetUrl']);
    expect(ttlOfLastPut(put)).toBe(3600);
  });

  it('la plus récente : un seul détail lu', async () => {
    const { detailsRead } = helloAssoFetch({
      forms: [
        listed('sept', { meta: { createdAt: '2026-09-01T10:00:00+02:00' } }),
        listed('nov', { meta: { createdAt: '2026-11-01T10:00:00+01:00' } }),
      ],
      details: { sept: OPEN_DETAIL, nov: OPEN_DETAIL },
    });
    const { env } = makeEnv();

    const result = await loadShop(env, NOW);

    expect(result).toMatchObject({
      body: { shop: { title: 'Boutique nov' } },
    });
    expect(detailsRead()).toHaveLength(1);
  });

  it('la plus récente pas encore en vente : la suivante est servie', async () => {
    const { detailsRead } = helloAssoFetch({
      forms: [
        listed('sept', { meta: { createdAt: '2026-09-01T10:00:00+02:00' } }),
        listed('nov', { meta: { createdAt: '2026-11-01T10:00:00+01:00' } }),
      ],
      details: {
        sept: OPEN_DETAIL,
        nov: { saleStartDate: '2026-12-01T00:00:00+01:00' },
      },
    });
    const { env } = makeEnv();

    expect(await loadShop(env, NOW)).toMatchObject({
      body: { shop: { title: 'Boutique sept' } },
    });
    expect(detailsRead()).toHaveLength(2);
  });

  it('ventes closes : écartée ; endDate passé : écartée ; toutes écartées : fermée', async () => {
    const { detailsRead } = helloAssoFetch({
      forms: [
        listed('vente-close', {
          meta: { createdAt: '2026-11-02T10:00:00+01:00' },
        }),
        listed('fin-passee', {
          endDate: '2026-11-09T23:59:00+01:00',
          meta: { createdAt: '2026-11-01T10:00:00+01:00' },
        }),
      ],
      details: {
        'vente-close': { saleEndDate: '2026-11-10T11:00:00Z' },
        'fin-passee': OPEN_DETAIL,
      },
    });
    const { env } = makeEnv();

    expect(await loadShop(env, NOW)).toEqual({
      kind: 'ok',
      body: { status: 'closed' },
    });
    expect(detailsRead()).toEqual([
      expect.stringContaining('/vente-close/public'),
    ]);
  });

  it('ordre : sans createdAt en dernier, à égalité par formSlug', async () => {
    const { detailsRead } = helloAssoFetch({
      forms: [
        listed('sans-date', { meta: {} }),
        listed('b-boutique'),
        listed('a-boutique'),
      ],
      details: {
        'sans-date': { saleEndDate: '2026-11-01T00:00:00Z' },
        'b-boutique': { saleEndDate: '2026-11-01T00:00:00Z' },
        'a-boutique': { saleEndDate: '2026-11-01T00:00:00Z' },
      },
    });
    const { env } = makeEnv();

    await loadShop(env, NOW);

    expect(
      detailsRead().map((url) => /Shop\/([^/]+)\//.exec(url)?.[1]),
    ).toEqual(['a-boutique', 'b-boutique', 'sans-date']);
  });

  it('éléments incomplets : sans formSlug ou privé, ignoré sans détail lu', async () => {
    const { detailsRead } = helloAssoFetch({
      forms: [
        { ...listed('x'), formSlug: undefined },
        listed('prive', { state: 'Private' }),
      ],
      details: { prive: OPEN_DETAIL },
    });
    const { env } = makeEnv();

    expect(await loadShop(env, NOW)).toEqual({
      kind: 'ok',
      body: { status: 'closed' },
    });
    expect(detailsRead()).toHaveLength(0);
  });

  it.each([
    ['http', { widgetFullUrl: 'http://www.helloasso.com/w' }],
    ['hôte étranger', { widgetFullUrl: 'https://evil.example/w' }],
    ['absente', { widgetFullUrl: undefined }],
    ['url étrangère', { url: 'https://evil.example/b' }],
    ['titre vide', { title: '  ' }],
  ])(
    'URL refusée (%s) : indisponible, gardée 3600 s',
    async (_label, extra) => {
      helloAssoFetch({
        forms: [listed('maillots', extra)],
        details: { maillots: OPEN_DETAIL },
      });
      const { env, put } = makeEnv();

      expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
      expect(ttlOfLastPut(put)).toBe(3600);
      expect(errors).toHaveBeenCalledWith(
        'shop: boutique retenue inutilisable',
      );
    },
  );

  it('hôte sandbox : refusé en production, accepté avec la base sandbox', async () => {
    const form = listed('maillots', {
      url: 'https://www.helloasso-sandbox.com/associations/pumas/boutiques/maillots',
      widgetFullUrl:
        'https://www.helloasso-sandbox.com/associations/pumas/boutiques/maillots/widget',
    });
    helloAssoFetch({ forms: [form], details: { maillots: OPEN_DETAIL } });

    expect(await loadShop(makeEnv().env, NOW)).toEqual({
      kind: 'unavailable',
    });
    expect(
      await loadShop(
        makeEnv({ HELLOASSO_API_BASE_URL: SANDBOX_BASE }).env,
        NOW,
      ),
    ).toMatchObject({ kind: 'ok', body: { status: 'open' } });
  });

  it('détail illisible : indisponible sans repli, gardé 300 s', async () => {
    const { detailsRead } = helloAssoFetch({
      forms: [
        listed('sept', { meta: { createdAt: '2026-09-01T10:00:00+02:00' } }),
        listed('nov', { meta: { createdAt: '2026-11-01T10:00:00+01:00' } }),
      ],
      details: { sept: OPEN_DETAIL, nov: 500 },
    });
    const { env, put } = makeEnv();

    expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
    expect(detailsRead()).toHaveLength(1);
    expect(ttlOfLastPut(put)).toBe(SHOP_FAILURE_TTL_SECONDS);
  });

  describe('durée de garde des échecs', () => {
    it('401 sur le jeton : 3600 s', async () => {
      helloAssoFetch({
        forms: [],
        details: {},
        token: jsonResponse({ error: 'x' }, 401),
      });
      const { env, put } = makeEnv();

      expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
      expect(ttlOfLastPut(put)).toBe(SHOP_CACHE_TTL_SECONDS);
    });

    it('429 : 300 s', async () => {
      helloAssoFetch({
        forms: [],
        details: {},
        token: jsonResponse({}, 429),
      });
      const { env, put } = makeEnv();

      await loadShop(env, NOW);

      expect(ttlOfLastPut(put)).toBe(300);
    });

    it('fetch rejette : 300 s', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new TypeError('réseau')),
      );
      const { env, put } = makeEnv();

      expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
      expect(ttlOfLastPut(put)).toBe(300);
    });

    it('date de vente illisible : 3600 s', async () => {
      helloAssoFetch({
        forms: [listed('maillots')],
        details: { maillots: { saleEndDate: 'bientôt' } },
      });
      const { env, put } = makeEnv();

      expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
      expect(ttlOfLastPut(put)).toBe(3600);
    });
  });

  it('cache : un second appel rend le même résultat sans fetch', async () => {
    const { fetchMock } = helloAssoFetch({
      forms: [listed('maillots')],
      details: { maillots: OPEN_DETAIL },
    });
    const { env } = makeEnv();

    const first = await loadShop(env, NOW);
    fetchMock.mockClear();
    const second = await loadShop(env, NOW);

    expect(second).toEqual(first);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cache : un échec gardé est resservi sans fetch', async () => {
    const { fetchMock } = helloAssoFetch({
      forms: [],
      details: {},
      token: jsonResponse({}, 503),
    });
    const { env } = makeEnv();

    await loadShop(env, NOW);
    fetchMock.mockClear();

    expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cache : une entrée corrompue est relue depuis HelloAsso et réécrite', async () => {
    const { fetchMock } = helloAssoFetch({ forms: [], details: {} });
    const { env, kv, put } = makeEnv();
    await kv.put(SHOP_CACHE_KEY, '{');
    put.mockClear();

    expect(await loadShop(env, NOW)).toEqual({
      kind: 'ok',
      body: { status: 'closed' },
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('KV illisible : indisponible, aucun fetch', async () => {
    const { fetchMock } = helloAssoFetch({ forms: [], details: {} });
    const { env, kv } = makeEnv();
    vi.spyOn(kv, 'get').mockRejectedValue(new Error('KV down'));

    expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(errors).toHaveBeenCalledWith('shop: cache illisible', 'Error');
    expect(JSON.stringify(errors.mock.calls)).not.toContain('KV down');
  });

  it('KV non inscriptible : disjoncteur ouvert 5 min, sans rappeler HelloAsso', async () => {
    const { fetchMock } = helloAssoFetch({
      forms: [listed('maillots')],
      details: { maillots: OPEN_DETAIL },
    });
    const { env, put } = makeEnv();
    put.mockRejectedValueOnce(new Error('quota'));

    expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
    expect(fetchMock).toHaveBeenCalled();

    fetchMock.mockClear();
    const justBefore = new Date(NOW.getTime() + 299_000);
    expect(await loadShop(env, justBefore)).toEqual({ kind: 'unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();

    const after = new Date(NOW.getTime() + 301_000);
    expect(await loadShop(env, after)).toMatchObject({
      kind: 'ok',
      body: { status: 'open' },
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('disjoncteur ouvert : une entrée KV valide est encore servie', async () => {
    const { fetchMock } = helloAssoFetch({ forms: [], details: {} });
    const { env, kv, put } = makeEnv();
    put.mockRejectedValueOnce(new Error('quota'));
    await loadShop(env, NOW);
    await kv.put(
      SHOP_CACHE_KEY,
      JSON.stringify({ kind: 'ok', body: { status: 'closed' } }),
    );
    fetchMock.mockClear();

    expect(await loadShop(env, NOW)).toEqual({
      kind: 'ok',
      body: { status: 'closed' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('KV non inscriptible : indisponible', async () => {
    helloAssoFetch({ forms: [], details: {} });
    const { env, put } = makeEnv();
    put.mockRejectedValue(new Error('quota'));

    expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
    expect(errors).toHaveBeenCalledWith('shop: cache non écrit', 'Error');
    expect(JSON.stringify(errors.mock.calls)).not.toContain('quota');
  });

  it.each([
    ['dans 10 min', '2026-11-10T12:10:00Z', 600],
    ['dans 20 s', '2026-11-10T12:00:20Z', 60],
    ['dans 2 h', '2026-11-10T14:00:00Z', 3600],
  ])('fin des ventes %s : expirationTtl %i', async (_label, end, ttl) => {
    helloAssoFetch({
      forms: [listed('maillots')],
      details: { maillots: { saleEndDate: end } },
    });
    const { env, put } = makeEnv();

    await loadShop(env, NOW);

    expect(ttlOfLastPut(put)).toBe(ttl);
  });

  it('endDate de la liste dans 10 min, sans saleEndDate : expirationTtl 600', async () => {
    helloAssoFetch({
      forms: [listed('maillots', { endDate: '2026-11-10T12:10:00Z' })],
      details: { maillots: {} },
    });
    const { env, put } = makeEnv();

    const result = await loadShop(env, NOW);

    expect(ttlOfLastPut(put)).toBe(600);
    expect(JSON.stringify(result)).not.toContain('salesEndAt');
  });

  it.each([
    ['dans 15 min', '2026-11-10T12:15:00Z', 900],
    ['dans 20 s', '2026-11-10T12:00:20Z', 60],
    ['dans 2 h', '2026-11-10T14:00:00Z', 3600],
  ])(
    'la plus récente en vente %s (%s), une plus ancienne servie : expirationTtl %i',
    async (_label, start, ttl) => {
      helloAssoFetch({
        forms: [
          listed('sept', { meta: { createdAt: '2026-09-01T10:00:00+02:00' } }),
          listed('nov', { meta: { createdAt: '2026-11-01T10:00:00+01:00' } }),
        ],
        details: {
          sept: { saleEndDate: '2026-11-29T23:59:00+01:00' },
          nov: { saleStartDate: start },
        },
      });
      const { env, put } = makeEnv();

      expect(await loadShop(env, NOW)).toMatchObject({
        body: { shop: { title: 'Boutique sept' } },
      });
      expect(ttlOfLastPut(put)).toBe(ttl);
    },
  );

  it('fin des ventes avant le prochain début : expirationTtl à la fin', async () => {
    helloAssoFetch({
      forms: [
        listed('sept', { meta: { createdAt: '2026-09-01T10:00:00+02:00' } }),
        listed('nov', { meta: { createdAt: '2026-11-01T10:00:00+01:00' } }),
      ],
      details: {
        sept: { saleEndDate: '2026-11-10T12:10:00Z' },
        nov: { saleStartDate: '2026-11-10T12:15:00Z' },
      },
    });
    const { env, put } = makeEnv();

    await loadShop(env, NOW);

    expect(ttlOfLastPut(put)).toBe(600);
  });

  it('fermée, une boutique en vente dans 15 min : expirationTtl 900', async () => {
    helloAssoFetch({
      forms: [listed('nov')],
      details: { nov: { saleStartDate: '2026-11-10T12:15:00Z' } },
    });
    const { env, put } = makeEnv();

    expect(await loadShop(env, NOW)).toEqual({
      kind: 'ok',
      body: { status: 'closed' },
    });
    expect(ttlOfLastPut(put)).toBe(900);
  });

  it('exception inattendue : indisponible gardé 3600 s, classe seule journalisée', async () => {
    class BoomError extends Error {
      constructor() {
        super(`boom ${TOKEN} 123`);
        this.name = 'BoomError';
      }
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          get ok(): boolean {
            throw new BoomError();
          },
        }),
      ),
    );
    const { env, put } = makeEnv();

    expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
    expect(ttlOfLastPut(put)).toBe(3600);
    expect(errors).toHaveBeenCalledWith(
      'shop: projection impossible',
      'BoomError',
    );
    expect(JSON.stringify(errors.mock.calls)).not.toContain('123');
    expect(JSON.stringify(errors.mock.calls)).not.toContain(TOKEN);
  });

  it('createdAt qui n’est pas une chaîne : traité comme absent, classé en dernier', async () => {
    const { detailsRead } = helloAssoFetch({
      forms: [
        listed('sans-date', { meta: { createdAt: 123 } }),
        listed('datee', { meta: { createdAt: '2026-09-01T10:00:00+02:00' } }),
      ],
      details: { 'sans-date': OPEN_DETAIL, datee: OPEN_DETAIL },
    });
    const { env } = makeEnv();

    expect(await loadShop(env, NOW)).toMatchObject({
      body: { shop: { title: 'Boutique datee' } },
    });
    expect(detailsRead()).toHaveLength(1);
  });

  describe('dates illisibles', () => {
    const NEWEST = { createdAt: '2026-11-01T10:00:00+01:00' };
    const OLDER = { createdAt: '2026-09-01T10:00:00+02:00' };

    it.each([
      ['formSlug', 7],
      ['title', 123],
      ['url', {}],
      ['widgetFullUrl', []],
    ])(
      'une ancienne boutique dont le %s est mal typé ne gêne pas la plus récente',
      async (field, value) => {
        helloAssoFetch({
          forms: [
            listed('ancienne', { meta: OLDER, [field]: value }),
            listed('nov', { meta: NEWEST }),
          ],
          details: { nov: OPEN_DETAIL, ancienne: OPEN_DETAIL },
        });

        expect(await loadShop(makeEnv().env, NOW)).toMatchObject({
          kind: 'ok',
          body: { status: 'open', shop: { title: 'Boutique nov' } },
        });
        expect(errors).not.toHaveBeenCalled();
      },
    );

    it('createdAt illisible : traité comme absent, classé en dernier, sans journal', async () => {
      const { detailsRead } = helloAssoFetch({
        forms: [
          listed('illisible', { meta: { createdAt: 'bientôt' } }),
          listed('datee', { meta: OLDER }),
        ],
        details: { illisible: OPEN_DETAIL, datee: OPEN_DETAIL },
      });

      expect(await loadShop(makeEnv().env, NOW)).toMatchObject({
        body: { shop: { title: 'Boutique datee' } },
      });
      expect(detailsRead()).toHaveLength(1);
      expect(errors).not.toHaveBeenCalled();
    });

    it('endDate illisible d’une boutique jamais atteinte : ignorée', async () => {
      helloAssoFetch({
        forms: [
          listed('nov', { meta: NEWEST }),
          listed('ancienne', { meta: OLDER, endDate: 'bientôt' }),
        ],
        details: { nov: OPEN_DETAIL, ancienne: OPEN_DETAIL },
      });

      expect(await loadShop(makeEnv().env, NOW)).toMatchObject({
        body: { shop: { title: 'Boutique nov' } },
      });
      expect(errors).not.toHaveBeenCalled();
    });

    it('ignore une date illisible quand une autre borne ferme déjà la boutique atteinte', async () => {
      const { detailsRead } = helloAssoFetch({
        forms: [
          listed('close', {
            meta: { createdAt: '2026-11-03T10:00:00+01:00' },
            endDate: 'bientôt',
          }),
          listed('pas-commencee', {
            meta: { createdAt: '2026-11-02T10:00:00+01:00' },
          }),
          listed('fin-passee', {
            meta: NEWEST,
            endDate: '2026-11-09T23:59:00+01:00',
          }),
          listed('sept', { meta: OLDER }),
        ],
        details: {
          close: { saleEndDate: '2026-11-10T11:00:00Z' },
          'pas-commencee': {
            saleStartDate: '2026-12-01T00:00:00+01:00',
            saleEndDate: 'bientôt',
          },
          'fin-passee': { saleStartDate: 'bientôt' },
          sept: OPEN_DETAIL,
        },
      });

      expect(await loadShop(makeEnv().env, NOW)).toMatchObject({
        body: { shop: { title: 'Boutique sept' } },
      });
      expect(
        detailsRead().map((url) => /Shop\/([^/]+)\//.exec(url)?.[1]),
      ).toEqual(['close', 'pas-commencee', 'sept']);
      expect(errors).not.toHaveBeenCalled();
    });

    it.each([
      ['endDate', { endDate: 'bientôt' }, OPEN_DETAIL, 'liste'],
      ['saleStartDate', {}, { saleStartDate: 'bientôt' }, 'détail'],
      ['saleEndDate', {}, { saleEndDate: 'bientôt' }, 'détail'],
    ])(
      '%s illisible qui décide de la boutique atteinte : indisponible 3600 s, sans repli, journalisé une fois',
      async (_field, extra, detail, step) => {
        const { detailsRead } = helloAssoFetch({
          forms: [
            listed('nov', { meta: NEWEST, ...extra }),
            listed('sept', { meta: OLDER }),
          ],
          details: { nov: detail, sept: OPEN_DETAIL },
        });
        const { env, put } = makeEnv();

        expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
        expect(detailsRead()).toHaveLength(1);
        expect(ttlOfLastPut(put)).toBe(3600);
        expect(errors.mock.calls).toEqual([
          [`helloasso: ${step} réponse inattendue`],
        ]);
      },
    );
  });

  it.each([401, 500])(
    'jeton obtenu puis liste en %i : jamais journalisé',
    async (status) => {
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL) =>
          Promise.resolve(
            String(input).endsWith('/oauth2/token')
              ? jsonResponse({ access_token: TOKEN })
              : jsonResponse({ message: TOKEN }, status),
          ),
        ),
      );
      const { env } = makeEnv();

      expect(await loadShop(env, NOW)).toEqual({ kind: 'unavailable' });
      expect(errors).toHaveBeenCalled();
      expect(JSON.stringify(errors.mock.calls)).not.toContain(TOKEN);
    },
  );

  it('jeton : un seul appel par rafraîchissement, jamais journalisé ni gardé', async () => {
    const { calls } = helloAssoFetch({
      forms: [listed('maillots')],
      details: { maillots: OPEN_DETAIL },
    });
    const { env, kv, put } = makeEnv();

    await loadShop(env, NOW);
    helloAssoFetch({ forms: [], details: {}, token: jsonResponse({}, 500) });
    await loadShop(makeEnv().env, NOW);

    expect(calls.filter((url) => url.endsWith('/oauth2/token'))).toHaveLength(
      1,
    );
    expect(JSON.stringify(errors.mock.calls)).not.toContain(TOKEN);
    expect(JSON.stringify(put.mock.calls)).not.toContain(TOKEN);
    expect(await kv.get(SHOP_CACHE_KEY)).not.toContain(TOKEN);
  });
});
