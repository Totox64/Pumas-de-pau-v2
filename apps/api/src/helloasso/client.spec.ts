import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import {
  fetchAccessToken,
  fetchFormDetail,
  fetchPublicForms,
  HELLOASSO_FETCH_TIMEOUT_MS,
  helloAssoConfig,
  helloAssoInstant,
  HelloAssoUpstreamError,
  isAhead,
  isPast,
  readHelloAssoDate,
  type HelloAssoConfig,
} from './client';

const CONFIG: HelloAssoConfig = {
  clientId: 'cid-123',
  clientSecret: 's3cr3t',
  organizationSlug: 'pumas-de-pau',
  apiBaseUrl: 'https://api.helloasso.com',
  sandbox: false,
};

const SIMPLE_CONFIG: HelloAssoConfig = {
  clientId: 'id',
  clientSecret: 'secret',
  organizationSlug: 'pumas-de-pau',
  apiBaseUrl: 'https://api.helloasso.com',
  sandbox: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function env(values: Record<string, string | undefined>): Bindings {
  return values as unknown as Bindings;
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('une erreur était attendue');
}

const FORM = {
  formSlug: 'adhesion-2026',
  title: 'Adhésion 2026',
  state: 'Public',
  url: 'https://www.helloasso.com/associations/pumas-de-pau/adhesions/adhesion-2026',
  widgetFullUrl:
    'https://www.helloasso.com/associations/pumas-de-pau/adhesions/adhesion-2026/widget',
  endDate: '2027-01-31T23:30:00+00:00',
};

type Call = () => Promise<unknown>;

const CALLS: Record<string, Call> = {
  fetchAccessToken: () => fetchAccessToken(CONFIG),
  fetchPublicForms: () => fetchPublicForms(CONFIG, 'tok', 'Membership'),
  fetchFormDetail: () =>
    fetchFormDetail(CONFIG, 'tok', 'Membership', 'adhesion-2026'),
};

/** A valid 200 body for each call. */
const VALID_BODY: Record<string, unknown> = {
  fetchAccessToken: { access_token: 'tok' },
  fetchPublicForms: { data: [FORM] },
  fetchFormDetail: { saleStartDate: null, saleEndDate: null },
};

describe('helloAssoConfig', () => {
  const complete = {
    HELLOASSO_CLIENT_ID: 'id',
    HELLOASSO_CLIENT_SECRET: 'secret',
    HELLOASSO_ORGANIZATION_SLUG: 'pumas-de-pau',
  };

  it('construit la configuration complète, avec la base API par défaut', () => {
    expect(helloAssoConfig(env(complete))).toEqual(SIMPLE_CONFIG);
    expect(
      helloAssoConfig(
        env({
          ...complete,
          HELLOASSO_API_BASE_URL: 'https://api.helloasso-sandbox.com/',
        }),
      ),
    ).toEqual({
      ...SIMPLE_CONFIG,
      apiBaseUrl: 'https://api.helloasso-sandbox.com',
      sandbox: true,
    });
  });

  it("renvoie null quand l'identifiant, le secret ou le slug manque", () => {
    expect(helloAssoConfig(env({ ...complete, HELLOASSO_CLIENT_ID: '' }))).toBe(
      null,
    );
    expect(
      helloAssoConfig(env({ ...complete, HELLOASSO_CLIENT_SECRET: undefined })),
    ).toBe(null);
    expect(
      helloAssoConfig(env({ ...complete, HELLOASSO_ORGANIZATION_SLUG: '' })),
    ).toBe(null);
  });

  it("renvoie null quand l'URL d'API n'est pas exactement une origine HelloAsso", () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    for (const base of [
      'http://api.helloasso.com',
      'https://evil.example',
      'https://api.helloasso.com:8443',
      'https://user:pass@api.helloasso.com',
      'https://api.helloasso.com.evil.example',
      'https://api.helloasso.com/v5',
      'pas une url',
    ]) {
      expect(
        helloAssoConfig(env({ ...complete, HELLOASSO_API_BASE_URL: base })),
      ).toBe(null);
    }
    for (const call of error.mock.calls) {
      expect(call).toEqual(['helloasso: HELLOASSO_API_BASE_URL refusée']);
    }
    vi.restoreAllMocks();
  });
});

describe('client HelloAsso', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: [] }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const loggedText = () =>
    vi.mocked(console.error).mock.calls.flat().map(String).join(' ');

  describe('sécurité des appels', () => {
    it.each(Object.keys(CALLS))(
      '%s : ne suit jamais une redirection (mode manuel)',
      async (name) => {
        fetchMock.mockResolvedValue(jsonResponse(VALID_BODY[name]));
        await CALLS[name]();
        expect(fetchMock.mock.calls[0][1]).toMatchObject({
          redirect: 'manual',
        });
      },
    );

    it('traite une redirection 302 comme un échec transitoire, sans la suivre ni journaliser sa cible', async () => {
      fetchMock.mockResolvedValue(
        new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/steal?secret' },
        }),
      );
      await expect(fetchAccessToken(CONFIG)).rejects.toMatchObject({
        persistent: false,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(console.error).toHaveBeenCalledWith(
        'helloasso: token refusé (302)',
      );
      for (const call of vi.mocked(console.error).mock.calls) {
        expect(JSON.stringify(call)).not.toContain('evil.example');
      }
    });

    it('encode le slug d’organisation dans la liste et le détail', async () => {
      const config = { ...CONFIG, organizationSlug: 'a/b?c#d' };
      fetchMock.mockResolvedValue(jsonResponse({ data: [] }));
      await fetchPublicForms(config, 'tok', 'Membership');
      fetchMock.mockResolvedValue(jsonResponse(VALID_BODY['fetchFormDetail']));
      await fetchFormDetail(config, 'tok', 'Membership', 'x');
      for (const call of fetchMock.mock.calls) {
        expect(String(call[0])).toContain('/organizations/a%2Fb%3Fc%23d/');
      }
    });

    it('borne chaque appel par un délai', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: 'tok' }));
      await fetchAccessToken(SIMPLE_CONFIG);
      await fetchPublicForms(SIMPLE_CONFIG, 'tok', 'Shop');
      fetchMock.mockResolvedValueOnce(jsonResponse({}));
      await fetchFormDetail(SIMPLE_CONFIG, 'tok', 'Shop', 'x');

      expect(fetchMock).toHaveBeenCalledTimes(3);
      for (const [, init] of fetchMock.mock.calls as [string, RequestInit][]) {
        expect(init.signal).toBeInstanceOf(AbortSignal);
        expect(init.redirect).toBe('manual');
      }
    });
  });

  describe('fetchAccessToken', () => {
    it('poste les identifiants dans le corps, jamais dans l’URL, et renvoie le jeton', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ access_token: 'tok' }));

      await expect(fetchAccessToken(CONFIG)).resolves.toBe('tok');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.helloasso.com/oauth2/token');
      expect(url).not.toContain('cid-123');
      expect(url).not.toContain('s3cr3t');
      expect(init.method).toBe('POST');
      expect(new Headers(init.headers).get('content-type')).toBe(
        'application/x-www-form-urlencoded',
      );
      const body = new URLSearchParams(init.body as string);
      expect(body.get('grant_type')).toBe('client_credentials');
      expect(body.get('client_id')).toBe('cid-123');
      expect(body.get('client_secret')).toBe('s3cr3t');
    });

    it('envoie un corps de formulaire exact', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ access_token: 'tok' }));
      await fetchAccessToken(SIMPLE_CONFIG);
      expect(String(fetchMock.mock.calls[0][1].body)).toBe(
        'grant_type=client_credentials&client_id=id&client_secret=secret',
      );
    });

    it('signale un refus, une réponse inattendue et une injoignabilité', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({}, 401));
      const refused = await failureOf(fetchAccessToken(SIMPLE_CONFIG));
      expect(refused).toBeInstanceOf(HelloAssoUpstreamError);
      expect(refused).toMatchObject({ persistent: true });

      fetchMock.mockResolvedValueOnce(jsonResponse({ nope: true }));
      expect(await failureOf(fetchAccessToken(SIMPLE_CONFIG))).toMatchObject({
        persistent: true,
      });

      fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: '' }));
      expect(await failureOf(fetchAccessToken(SIMPLE_CONFIG))).toMatchObject({
        persistent: true,
      });

      fetchMock.mockRejectedValueOnce(new TypeError('network'));
      expect(await failureOf(fetchAccessToken(SIMPLE_CONFIG))).toMatchObject({
        persistent: false,
      });
    });
  });

  describe('fetchPublicForms', () => {
    it('appelle la liste publique du type demandé avec le jeton et projette les champs', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({
          data: [
            FORM,
            { ...FORM, formSlug: 'b', endDate: undefined, extra: 1 },
          ],
        }),
      );

      const forms = await fetchPublicForms(CONFIG, 'tok', 'Membership');

      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(
        'https://api.helloasso.com/v5/organizations/pumas-de-pau/forms?formTypes=Membership&states=Public&pageSize=20',
      );
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok');
      expect(forms).toEqual([
        { ...FORM, createdAt: null },
        { ...FORM, formSlug: 'b', endDate: null, createdAt: null },
      ]);
    });

    it('lit le type Shop et la date de création, un champ absent valant null', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({
          data: [
            { formSlug: 'a', meta: { createdAt: '2026-10-01T10:00:00+02:00' } },
            { formSlug: 'b', state: 7, endDate: 7, meta: { createdAt: 7 } },
          ],
        }),
      );

      const forms = await fetchPublicForms(SIMPLE_CONFIG, 'tok', 'Shop');

      const empty = {
        title: null,
        state: null,
        url: null,
        widgetFullUrl: null,
        endDate: null,
      };
      expect(forms).toEqual([
        { ...empty, formSlug: 'a', createdAt: '2026-10-01T10:00:00+02:00' },
        { ...empty, formSlug: 'b', createdAt: null },
      ]);
      expect(String(fetchMock.mock.calls[0][0])).toBe(
        'https://api.helloasso.com/v5/organizations/pumas-de-pau/forms?formTypes=Shop&states=Public&pageSize=20',
      );
    });

    it('renvoie une liste vide quand data est vide', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ data: [] }));
      await expect(
        fetchPublicForms(CONFIG, 'tok', 'Membership'),
      ).resolves.toEqual([]);
    });

    it('signale les échecs, transitoires ou non', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({}));
      expect(
        await failureOf(fetchPublicForms(SIMPLE_CONFIG, 'tok', 'Shop')),
      ).toMatchObject({ persistent: true });

      const expectations: [number, boolean][] = [
        [429, false],
        [503, false],
        [403, true],
        [404, true],
      ];
      for (const [status, persistent] of expectations) {
        fetchMock.mockResolvedValueOnce(jsonResponse({}, status));
        expect(
          await failureOf(fetchPublicForms(SIMPLE_CONFIG, 'tok', 'Shop')),
        ).toMatchObject({ persistent });
      }
    });
  });

  describe('fetchFormDetail', () => {
    it('appelle le détail public du type demandé avec le slug encodé', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({
          saleStartDate: '2026-09-01T00:00:00+00:00',
          saleEndDate: '2027-01-31T23:30:00+00:00',
        }),
      );

      const detail = await fetchFormDetail(
        CONFIG,
        'tok',
        'Membership',
        'a b/c',
      );

      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(
        'https://api.helloasso.com/v5/organizations/pumas-de-pau/forms/Membership/a%20b%2Fc/public',
      );
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok');
      expect(detail).toEqual({
        saleStartDate: '2026-09-01T00:00:00+00:00',
        saleEndDate: '2027-01-31T23:30:00+00:00',
      });
    });

    it('lit le détail d’une boutique, slug encodé', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ saleEndDate: 'd' }));

      await expect(
        fetchFormDetail(SIMPLE_CONFIG, 'tok', 'Shop', 'ma boutique'),
      ).resolves.toEqual({ saleStartDate: null, saleEndDate: 'd' });

      expect(String(fetchMock.mock.calls[0][0])).toBe(
        'https://api.helloasso.com/v5/organizations/pumas-de-pau/forms/Shop/ma%20boutique/public',
      );
    });

    it('renvoie null pour les dates absentes', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}));
      await expect(
        fetchFormDetail(CONFIG, 'tok', 'Membership', 'x'),
      ).resolves.toEqual({
        saleStartDate: null,
        saleEndDate: null,
      });
    });

    it("signale un corps qui n'est pas un objet", async () => {
      fetchMock.mockResolvedValue(jsonResponse([1]));
      expect(
        await failureOf(fetchFormDetail(SIMPLE_CONFIG, 'tok', 'Shop', 'x')),
      ).toMatchObject({ persistent: true });
    });
  });

  describe.each(Object.keys(CALLS))('classement des erreurs de %s', (name) => {
    const call = () => CALLS[name]();

    async function failure(): Promise<HelloAssoUpstreamError> {
      const error = await call().then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(HelloAssoUpstreamError);
      return error as HelloAssoUpstreamError;
    }

    it.each([401, 403, 404])('le statut %i est persistant', async (status) => {
      fetchMock.mockResolvedValue(jsonResponse({ error: 'x' }, status));
      expect((await failure()).persistent).toBe(true);
    });

    it.each([429, 500, 503])('le statut %i est transitoire', async (status) => {
      fetchMock.mockResolvedValue(jsonResponse({ error: 'x' }, status));
      expect((await failure()).persistent).toBe(false);
    });

    it('un rejet réseau est transitoire', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));
      expect((await failure()).persistent).toBe(false);
    });

    it('un délai dépassé est transitoire', async () => {
      fetchMock.mockRejectedValue(
        new DOMException('timed out', 'TimeoutError'),
      );
      expect((await failure()).persistent).toBe(false);
    });

    it.each([
      ['TimeoutError', new DOMException('cut', 'TimeoutError')],
      ['AbortError', new DOMException('cut', 'AbortError')],
      ['TypeError', new TypeError('connection reset')],
    ])(
      'une lecture du corps coupée (%s) est transitoire',
      async (_n, cause) => {
        fetchMock.mockResolvedValue({
          ok: true,
          status: 200,
          json: () => Promise.reject(cause),
        });
        expect((await failure()).persistent).toBe(false);
      },
    );

    it('pose un délai de HELLOASSO_FETCH_TIMEOUT_MS sur l’appel', async () => {
      const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
      fetchMock.mockResolvedValue(jsonResponse(VALID_BODY[name]));
      await call();
      expect(timeoutSpy).toHaveBeenCalledWith(HELLOASSO_FETCH_TIMEOUT_MS);
      expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    });

    it('un JSON illisible est persistant', async () => {
      fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
      expect((await failure()).persistent).toBe(true);
    });
  });

  it('traite un délai dépassé pendant la lecture du corps comme transitoire', async () => {
    const response = jsonResponse({ data: [] });
    vi.spyOn(response, 'json').mockRejectedValue(
      new DOMException('timeout', 'TimeoutError'),
    );
    fetchMock.mockResolvedValue(response);

    expect(
      await failureOf(fetchPublicForms(SIMPLE_CONFIG, 'tok', 'Shop')),
    ).toMatchObject({ persistent: false });
  });

  describe('charges utiles inattendues', () => {
    it('data qui n’est pas un tableau est persistant', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ data: {} }));
      await expect(
        fetchPublicForms(CONFIG, 'tok', 'Membership'),
      ).rejects.toMatchObject({ persistent: true });
    });

    it('access_token absent est persistant', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}));
      await expect(fetchAccessToken(CONFIG)).rejects.toMatchObject({
        persistent: true,
      });
    });

    it.each(['formSlug', 'title', 'url', 'widgetFullUrl'])(
      'un item dont %s n’est pas une chaîne est persistant',
      async (field) => {
        fetchMock.mockResolvedValue(
          jsonResponse({ data: [{ ...FORM, [field]: 42 }] }),
        );
        await expect(
          fetchPublicForms(CONFIG, 'tok', 'Membership'),
        ).rejects.toMatchObject({ persistent: true });
      },
    );

    it.each([['x'], [null], [[1]]])(
      'un item qui n’est pas un objet (%j) est persistant',
      async (item) => {
        fetchMock.mockResolvedValue(
          jsonResponse({ data: [{ formSlug: 'a' }, item] }),
        );
        await expect(
          fetchPublicForms(SIMPLE_CONFIG, 'tok', 'Shop'),
        ).rejects.toMatchObject({ persistent: true });
      },
    );
  });

  describe('journal', () => {
    const TOKEN = 'tok-9f3a';
    const BODY_TEXT = 'leaky-body-xyz';

    it.each([
      ['token', () => fetchAccessToken(CONFIG), 'token refusé (401)'],
      [
        'liste',
        () => fetchPublicForms(CONFIG, TOKEN, 'Membership'),
        'liste refusé (401)',
      ],
      [
        'détail',
        () => fetchFormDetail(CONFIG, TOKEN, 'Membership', 'adhesion-2026'),
        'détail refusé (401)',
      ],
    ])(
      'ne journalise que l’étape et le statut (%s)',
      async (_step, run, expected) => {
        fetchMock.mockResolvedValue(
          jsonResponse(
            { error: 'invalid_client', secret: 's3cr3t', text: BODY_TEXT },
            401,
          ),
        );

        await expect(run()).rejects.toBeInstanceOf(HelloAssoUpstreamError);

        const logged = loggedText();
        expect(logged).toContain(`helloasso: ${expected}`);
        for (const forbidden of [
          's3cr3t',
          'Bearer',
          'cid-123',
          TOKEN,
          BODY_TEXT,
          'invalid_client',
        ]) {
          expect(logged).not.toContain(forbidden);
        }
      },
    );

    it("ne journalise ni le corps d'erreur, ni le secret, ni le jeton (liste Shop)", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ error: 'secret-echo' }, 401));
      await failureOf(fetchPublicForms(SIMPLE_CONFIG, 'tok', 'Shop'));

      const logged = loggedText();
      expect(logged).not.toContain('secret-echo');
      expect(logged).not.toContain('secret');
      expect(logged).not.toContain('tok');
      expect(logged).toContain('401');
      expect(logged).toContain('liste');
    });

    it('ne journalise pas le message d’une erreur réseau', async () => {
      fetchMock.mockRejectedValue(
        new TypeError('fetch failed for client_secret=s3cr3t'),
      );
      await expect(fetchAccessToken(CONFIG)).rejects.toBeInstanceOf(
        HelloAssoUpstreamError,
      );
      expect(loggedText()).not.toContain('s3cr3t');
    });
  });
});

describe('readHelloAssoDate', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const expected = new Date('2026-11-29T22:59:00.000Z');

  it('lit une date avec décalage, avec sept décimales ou en UTC', () => {
    expect(readHelloAssoDate('2026-11-29T23:59:00+01:00')).toEqual(expected);
    expect(readHelloAssoDate('2026-11-29T23:59:00.0000000+01:00')).toEqual(
      expected,
    );
    expect(readHelloAssoDate('2026-11-29T22:59:00Z')).toEqual(expected);
  });

  it("lit une date sans décalage comme une heure de Paris, l'hiver et l'été", () => {
    expect(readHelloAssoDate('2026-11-29T23:59:00')).toEqual(expected);
    expect(readHelloAssoDate('2026-07-01T12:00:00')).toEqual(
      new Date('2026-07-01T10:00:00.000Z'),
    );
  });

  it("lit correctement une date sans décalage aux changements d'heure", () => {
    expect(readHelloAssoDate('2026-03-29T01:30:00')).toEqual(
      new Date('2026-03-29T00:30:00.000Z'),
    );
    expect(readHelloAssoDate('2026-10-25T01:30:00')).toEqual(
      new Date('2026-10-24T23:30:00.000Z'),
    );
  });

  it('lit une date seule comme minuit à Paris', () => {
    expect(readHelloAssoDate('2026-11-30')).toEqual(
      new Date('2026-11-29T23:00:00.000Z'),
    );
    expect(readHelloAssoDate('2026-07-01')).toEqual(
      new Date('2026-06-30T22:00:00.000Z'),
    );
  });

  it('tronque les décimales au-delà de la milliseconde sans décalage', () => {
    expect(readHelloAssoDate('2026-11-29T23:59:30.1234567')).toEqual(
      new Date('2026-11-29T22:59:30.123Z'),
    );
  });

  it('renvoie null quand la date est absente', () => {
    expect(readHelloAssoDate(undefined)).toBeNull();
    expect(readHelloAssoDate(null)).toBeNull();
  });

  it('signale une date illisible sans lever ni journaliser', () => {
    for (const raw of ['bientôt', '2026-13-29T23:59', '2026-11-29T25:00Z']) {
      expect(readHelloAssoDate(raw)).toBe('unreadable');
    }
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('isPast et isAhead ne retiennent qu’un instant lu', () => {
    const now = new Date('2026-11-10T12:00:00Z');
    expect(isPast(new Date('2026-11-10T12:00:00Z'), now)).toBe(true);
    expect(isPast(new Date('2026-11-10T12:00:01Z'), now)).toBe(false);
    expect(isAhead(new Date('2026-11-10T12:00:01Z'), now)).toBe(true);
    expect(isAhead(new Date('2026-11-10T12:00:00Z'), now)).toBe(false);
    for (const date of [null, 'unreadable' as const]) {
      expect(isPast(date, now)).toBe(false);
      expect(isAhead(date, now)).toBe(false);
    }
  });
});

describe('helloAssoInstant', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lit comme readHelloAssoDate, null quand la date est absente', () => {
    expect(helloAssoInstant('2026-11-29T23:59:00', 'etape')).toEqual(
      new Date('2026-11-29T22:59:00.000Z'),
    );
    expect(helloAssoInstant(null, 'etape')).toBeNull();
  });

  it('lève un échec persistant quand la date est illisible', () => {
    let error: unknown;
    try {
      helloAssoInstant('bientôt', 'etape');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(HelloAssoUpstreamError);
    expect(error).toMatchObject({ persistent: true });
    expect(errorSpy.mock.calls.flat().join(' ')).toContain('etape');
  });
});
