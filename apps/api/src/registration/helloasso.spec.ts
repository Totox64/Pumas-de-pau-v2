import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HELLOASSO_FETCH_TIMEOUT_MS,
  HelloAssoUpstreamError,
  fetchAccessToken,
  fetchFormDetail,
  fetchMembershipForms,
  type HelloAssoConfig,
} from './helloasso';

const CONFIG: HelloAssoConfig = {
  clientId: 'cid-123',
  clientSecret: 's3cr3t',
  organizationSlug: 'pumas-de-pau',
  apiBaseUrl: 'https://api.helloasso.com',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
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
  fetchMembershipForms: () => fetchMembershipForms(CONFIG, 'tok'),
  fetchFormDetail: () => fetchFormDetail(CONFIG, 'tok', 'adhesion-2026'),
};

/** A valid 200 body for each call. */
const VALID_BODY: Record<string, unknown> = {
  fetchAccessToken: { access_token: 'tok' },
  fetchMembershipForms: { data: [FORM] },
  fetchFormDetail: { saleStartDate: null, saleEndDate: null },
};

describe('client HelloAsso', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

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

    it('traite une redirection 302 comme un échec transitoire, sans la suivre', async () => {
      fetchMock.mockResolvedValue(
        new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/steal' },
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
      await fetchMembershipForms(config, 'tok');
      fetchMock.mockResolvedValue(jsonResponse(VALID_BODY['fetchFormDetail']));
      await fetchFormDetail(config, 'tok', 'x');
      for (const call of fetchMock.mock.calls) {
        expect(String(call[0])).toContain('/organizations/a%2Fb%3Fc%23d/');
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
  });

  describe('fetchMembershipForms', () => {
    it('appelle la liste publique avec le jeton et projette les champs', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({
          data: [
            FORM,
            { ...FORM, formSlug: 'b', endDate: undefined, extra: 1 },
          ],
        }),
      );

      const forms = await fetchMembershipForms(CONFIG, 'tok');

      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(
        'https://api.helloasso.com/v5/organizations/pumas-de-pau/forms?formTypes=Membership&states=Public&pageSize=20',
      );
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok');
      expect(forms).toEqual([FORM, { ...FORM, formSlug: 'b', endDate: null }]);
    });

    it('renvoie une liste vide quand data est vide', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ data: [] }));
      await expect(fetchMembershipForms(CONFIG, 'tok')).resolves.toEqual([]);
    });
  });

  describe('fetchFormDetail', () => {
    it('appelle le détail public avec le slug encodé', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({
          saleStartDate: '2026-09-01T00:00:00+00:00',
          saleEndDate: '2027-01-31T23:30:00+00:00',
        }),
      );

      const detail = await fetchFormDetail(CONFIG, 'tok', 'a b/c');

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

    it('renvoie null pour les dates absentes', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}));
      await expect(fetchFormDetail(CONFIG, 'tok', 'x')).resolves.toEqual({
        saleStartDate: null,
        saleEndDate: null,
      });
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

  describe('charges utiles inattendues', () => {
    it('data qui n’est pas un tableau est persistant', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ data: {} }));
      await expect(fetchMembershipForms(CONFIG, 'tok')).rejects.toMatchObject({
        persistent: true,
      });
    });

    it('access_token absent est persistant', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}));
      await expect(fetchAccessToken(CONFIG)).rejects.toMatchObject({
        persistent: true,
      });
    });

    it.each(['formSlug', 'title', 'url', 'widgetFullUrl'])(
      'un item sans %s chaîne est persistant',
      async (field) => {
        fetchMock.mockResolvedValue(
          jsonResponse({ data: [{ ...FORM, [field]: 42 }] }),
        );
        await expect(fetchMembershipForms(CONFIG, 'tok')).rejects.toMatchObject(
          { persistent: true },
        );
      },
    );
  });

  describe('journal', () => {
    const TOKEN = 'tok-9f3a';
    const BODY_TEXT = 'leaky-body-xyz';

    const loggedText = () =>
      vi.mocked(console.error).mock.calls.flat().map(String).join(' ');

    it.each([
      ['token', () => fetchAccessToken(CONFIG), 'token refusé (401)'],
      [
        'liste',
        () => fetchMembershipForms(CONFIG, TOKEN),
        'liste refusé (401)',
      ],
      [
        'détail',
        () => fetchFormDetail(CONFIG, TOKEN, 'adhesion-2026'),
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

    it('ne journalise pas le message d’une erreur réseau', async () => {
      fetchMock.mockRejectedValue(
        new TypeError('fetch failed for client_secret=s3cr3t'),
      );
      await expect(fetchAccessToken(CONFIG)).rejects.toBeInstanceOf(
        HelloAssoUpstreamError,
      );
      const logged = vi
        .mocked(console.error)
        .mock.calls.flat()
        .map(String)
        .join(' ');
      expect(logged).not.toContain('s3cr3t');
    });
  });
});
