import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { AppEnv } from '../bindings';
import { REGISTRATION_DOCUMENTS_PREFIX } from '../registration/documents';
import { resetRegistrationBreakerForTests } from '../registration/forms';
import {
  FakeD1Database,
  FakeKVNamespace,
  FakeR2Bucket,
} from '../testing/fake-bindings';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const SECRET = 'ha-secret-value';
const TOKEN = 'ha-token-value';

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
    resetRegistrationBreakerForTests();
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('répond 200 sans authentification avec les formulaires ouverts', async () => {
    const putSpy = vi.spyOn(cache, 'put');
    const res = await run();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(putSpy).toHaveBeenCalledWith('registration:v1', expect.any(String), {
      expirationTtl: 3600,
    });
    const body = (await res.json()) as {
      status: string;
      forms: { slug: string }[];
    };
    expect(body.status).toBe('open');
    expect(body.forms.map((f) => f.slug)).toEqual(['new', 'renew']);
    expect(urls().filter((u) => u.endsWith('/oauth2/token'))).toHaveLength(1);
    expect(urls().filter((u) => u.includes('/forms?'))).toHaveLength(1);
    expect(urls().filter((u) => u.includes('/public'))).toHaveLength(2);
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

  it('traite une exception non HelloAsso comme un échec persistant (3600 s), journalisée par sa classe', async () => {
    class BoomError extends Error {
      constructor() {
        super(`boom ${SECRET} ${TOKEN}`);
        this.name = 'BoomError';
      }
    }
    fetchMock.mockImplementation(() =>
      Promise.resolve({
        get ok(): boolean {
          throw new BoomError();
        },
      }),
    );
    const putSpy = vi.spyOn(cache, 'put');
    const res = await run();
    expect(res.status).toBe(502);
    expect(putSpy).toHaveBeenCalledWith('registration:v1', expect.any(String), {
      expirationTtl: 3600,
    });
    expect(errorSpy).toHaveBeenCalledWith(
      'registration: erreur inattendue',
      'BoomError',
    );
    const logs = JSON.stringify(errorSpy.mock.calls);
    expect(logs).not.toContain(SECRET);
    expect(logs).not.toContain(TOKEN);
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

  it('ouvre un disjoncteur 5 min après une écriture KV en échec, sans rappeler HelloAsso', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    const putSpy = vi
      .spyOn(cache, 'put')
      .mockRejectedValueOnce(new Error('kv down'));
    expect((await run()).status).toBe(502);
    expect(fetchMock).toHaveBeenCalled();

    fetchMock.mockClear();
    vi.setSystemTime(new Date('2026-11-10T12:04:59Z'));
    expect((await run()).status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.setSystemTime(new Date('2026-11-10T12:05:01Z'));
    const res = await run();
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalled();
    expect(putSpy).toHaveBeenCalledTimes(2);
  });

  it('sert encore une entrée KV valide pendant que le disjoncteur est ouvert', async () => {
    vi.spyOn(cache, 'put').mockRejectedValueOnce(new Error('kv down'));
    await run();
    await cache.put(
      'registration:v1',
      JSON.stringify({ kind: 'ok', body: { status: 'closed' } }),
    );
    fetchMock.mockClear();
    const res = await run();
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ne lit pas le détail d’un formulaire non public ou dont la validité est passée', async () => {
    const stale = {
      ...listItem('old', 'Ancienne saison'),
      endDate: '2026-06-30T00:00:00Z',
    };
    const priv = { ...listItem('priv', 'Privé'), state: 'Private' };
    list = [stale, priv, listItem('new', 'Inscription')];
    const res = await run();
    expect(res.status).toBe(200);
    const details = urls().filter((u) => u.includes('/public'));
    expect(details).toHaveLength(1);
    expect(details[0]).toContain('/Membership/new/public');
  });

  it('garde un formulaire à date de fin illisible comme candidat (échec persistant)', async () => {
    list = [{ ...listItem('odd', 'Bizarre'), endDate: 'bientôt' }];
    const res = await run();
    expect(res.status).toBe(502);
    expect(urls().filter((u) => u.includes('/public'))).toHaveLength(1);
    expect(errorSpy.mock.calls).toEqual([
      ['helloasso: liste réponse inattendue'],
    ]);
  });

  it.each(
    ['formSlug', 'title', 'url', 'widgetFullUrl'].flatMap((field) => [
      [field, undefined],
      [field, 42],
    ]),
  )(
    'répond 502 (échec persistant, 3600 s) quand le %s d’un formulaire listé vaut %j',
    async (field, value) => {
      list = [{ ...listItem('new', 'Inscription'), [field]: value }];
      const putSpy = vi.spyOn(cache, 'put');
      const res = await run();
      expect(res.status).toBe(502);
      expect(urls().filter((u) => u.includes('/public'))).toHaveLength(0);
      expect(putSpy).toHaveBeenCalledWith(
        'registration:v1',
        expect.any(String),
        { expirationTtl: 3600 },
      );
    },
  );

  it.each([
    ['10 minutes', '2026-11-10T12:10:00Z', 600],
    ['30 secondes', '2026-11-10T12:00:30Z', 60],
    ['2 heures', '2026-11-10T14:00:00Z', 3600],
  ])('borne le TTL de succès à la clôture (%s avant)', async (_l, end, ttl) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/oauth2/token')) {
        return Promise.resolve(jsonResponse({ access_token: TOKEN }));
      }
      if (url.includes('/forms?')) {
        return Promise.resolve(jsonResponse({ data: list }));
      }
      return Promise.resolve(
        jsonResponse({ saleStartDate: null, saleEndDate: end }),
      );
    });
    const putSpy = vi.spyOn(cache, 'put');
    expect((await run()).status).toBe(200);
    expect(putSpy).toHaveBeenCalledWith('registration:v1', expect.any(String), {
      expirationTtl: ttl,
    });
  });

  it('borne le TTL de succès à la fin de validité sans fin de vente', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    list = [
      { ...listItem('new', 'Inscription'), endDate: '2026-11-10T12:10:00Z' },
    ];
    const putSpy = vi.spyOn(cache, 'put');
    expect((await run()).status).toBe(200);
    expect(putSpy).toHaveBeenCalledWith('registration:v1', expect.any(String), {
      expirationTtl: 600,
    });
  });

  it.each([
    'http://api.helloasso.com',
    'https://evil.test',
    'https://api.helloasso.com.evil.test',
    'https://api.helloasso.com:8443',
    'https://api.helloasso.com/v5',
    'pas une url',
  ])('répond 503 sans appel pour la base d’API %s', async (base) => {
    env = {
      ...env,
      HELLOASSO_API_BASE_URL: base,
    } as unknown as AppEnv['Bindings'];
    const res = await run();
    expect(res.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tolère une barre finale sur la base d’API autorisée', async () => {
    env = {
      ...env,
      HELLOASSO_API_BASE_URL: 'https://api.helloasso.com/',
    } as unknown as AppEnv['Bindings'];
    expect((await run()).status).toBe(200);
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

  it('ne divulgue ni secret, ni jeton, ni corps d’erreur HelloAsso (détail 500)', async () => {
    detailStatus['renew'] = 500;
    const res = await run();
    const text = await res.text();
    const logs = JSON.stringify(errorSpy.mock.calls);
    for (const leak of [SECRET, TOKEN]) {
      expect(text).not.toContain(leak);
      expect(logs).not.toContain(leak);
    }
  });

  it('ne divulgue rien non plus quand la liste et le détail répondent 401', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('/oauth2/token')
        ? Promise.resolve(jsonResponse({ access_token: TOKEN }))
        : Promise.resolve(jsonResponse({ message: `${SECRET} ${TOKEN}` }, 401)),
    );
    const res = await run();
    const text = await res.text();
    const logs = JSON.stringify(errorSpy.mock.calls);
    expect(res.status).toBe(502);
    for (const leak of [SECRET, TOKEN, 'Bearer']) {
      expect(text).not.toContain(leak);
      expect(logs).not.toContain(leak);
    }
  });
});

describe('documents d’inscription (R2)', () => {
  let env: AppEnv['Bindings'];
  let media: FakeR2Bucket;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  const get = (path: string, url = 'https://app.pumas.test') =>
    createApp().request(`${url}/api/public/registration/${path}`, {}, env);
  const documents = (res: Response) =>
    res.json() as Promise<{
      documents: {
        fileName: string;
        label: string;
        extension: string;
        sizeBytes: number;
      }[];
    }>;

  beforeEach(() => {
    media = new FakeR2Bucket();
    env = {
      DB: new FakeD1Database(),
      SESSIONS: new FakeKVNamespace(),
      CACHE: new FakeKVNamespace(),
      MEDIA: media,
      SESSION_SECRET: 'test-secret-please-change',
    } as unknown as AppEnv['Bindings'];
    media.put('registration/Charte du club.pdf', 'abc');
    media.put('registration/Attestation de santé (majeur).pdf', 'xy');
    media.put('registration/notes.txt', 'n');
    media.put('registration/archive/vieux.pdf', 'v');
    media.put('photos/equipe.pdf', 'p');
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('liste les documents admis du préfixe, triés par libellé', async () => {
    const res = await get('documents');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    const body = await documents(res);
    expect(body.documents.map((d) => d.label)).toEqual([
      'Attestation de santé (majeur)',
      'Charte du club',
    ]);
    expect(body.documents[1]).toEqual({
      fileName: 'Charte du club.pdf',
      label: 'Charte du club',
      extension: 'pdf',
      sizeBytes: 3,
    });
  });

  it('répond 200 avec une liste vide quand le préfixe est vide', async () => {
    env = {
      ...env,
      MEDIA: new FakeR2Bucket(),
    } as unknown as AppEnv['Bindings'];
    const res = await get('documents');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ documents: [] });
  });

  it('ne sert que 20 documents, les premiers par libellé', async () => {
    for (let i = 1; i <= 25; i++) {
      media.put(`registration/Doc ${String(i).padStart(2, '0')}.pdf`, 'x');
    }
    const body = await documents(await get('documents'));
    expect(body.documents).toHaveLength(20);
    expect(body.documents[0].label).toBe('Attestation de santé (majeur)');
    expect(body.documents[19].label).toBe('Doc 18');
  });

  it('met la liste en cache de bord sous l’origine de la requête', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('caches', {
      default: {
        match: async (key: string) =>
          stored.has(key) ? new Response(stored.get(key)) : undefined,
        put: async (key: string, response: Response) => {
          stored.set(key, await response.text());
        },
      },
    });
    const listSpy = vi.spyOn(media, 'list');

    await get('documents');
    const second = await get('documents');

    expect(second.status).toBe(200);
    expect(listSpy).toHaveBeenCalledTimes(1);
    expect([...stored.keys()]).toEqual([
      'https://app.pumas.test/__cache/registration/documents/v1',
    ]);
  });

  it('répond 502 quand R2 échoue à la liste', async () => {
    media.failing = true;
    const res = await get('documents');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: {
        code: 'REGISTRATION_STORAGE_UNAVAILABLE',
        message: 'Les documents sont indisponibles, réessayez plus tard.',
      },
    });
    expect(errorSpy).toHaveBeenCalled();
  });

  it('télécharge un document avec ses en-têtes', async () => {
    const res = await get('documents/Charte%20du%20club.pdf');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('abc');
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="Charte du club.pdf"; filename*=UTF-8''Charte%20du%20club.pdf`,
    );
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('etag')).toBeTruthy();
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
  });

  it('sert le bon objet pour un nom avec espace, accent, apostrophe, % et #', async () => {
    const name = "Fiche d'adhésion 100% #2.pdf";
    media.put(`registration/${name}`, 'fiche');
    const listed = await documents(await get('documents'));
    expect(listed.documents.map((d) => d.fileName)).toContain(name);
    expect(listed.documents.map((d) => d.label)).toContain(
      "Fiche d'adhésion 100% #2",
    );

    const res = await get(`documents/${encodeURIComponent(name)}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('fiche');
    expect(media.requestedKeys).toEqual([`registration/${name}`]);
  });

  it.each([
    '..%2Fsecret.pdf',
    'a%2Fb.pdf',
    'a%5Cb.pdf',
    'notes.txt',
    '.pdf',
    'absent.pdf',
  ])('répond 404 pour le nom hostile ou absent %s', async (name) => {
    const res = await get(`documents/${name}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: {
        code: 'REGISTRATION_DOCUMENT_NOT_FOUND',
        message: 'Document introuvable.',
      },
    });
    expect(
      media.requestedKeys.every(
        (k) =>
          k.startsWith('registration/') &&
          !/[\\/]/.test(k.slice(REGISTRATION_DOCUMENTS_PREFIX.length)),
      ),
    ).toBe(true);
    if (name !== 'absent.pdf') expect(media.requestedKeys).toEqual([]);
  });

  it('répond 502 quand R2 échoue au téléchargement', async () => {
    media.failing = true;
    const res = await get('documents/Charte%20du%20club.pdf');
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'REGISTRATION_STORAGE_UNAVAILABLE',
    );
  });
});
