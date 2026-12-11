import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WBSC_FETCH_TIMEOUT_MS,
  WBSC_MAX_BODY_BYTES,
  WBSC_USER_AGENT,
  WbscError,
  careerUrl,
  eventStatsUrl,
  fetchWbscJson,
  fetchWbscText,
  gameLogsUrl,
  parseTeamPageUrl,
  playerPageUrl,
  safeWbscLink,
  teamPageUrl,
} from './wbsc-client';
import { fakeWbsc, fixture } from './testing/fake-wbsc';

const ref = { eventSlug: '2026-championnat-r1-baseball', wbscTeamId: '42023' };
const CHUNK_BYTES = 256 * 1024;

/** A body that never ends (256 KiB per read) and tells whether it was cancelled. */
function endlessBody() {
  let sent = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        sent += CHUNK_BYTES;
        controller.enqueue(new Uint8Array(CHUNK_BYTES).fill(0x20));
      },
      cancel() {
        cancelled = true;
      },
    },
    // Nothing is pulled before a read.
    { highWaterMark: 0 },
  );
  return { stream, bytesSent: () => sent, cancelled: () => cancelled };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('parseTeamPageUrl', () => {
  it.each([
    [
      'https://ffbs.wbsc.org/fr/events/2026-championnat-r1-baseball/teams/42023',
      ref,
    ],
    [
      'https://FFBS.wbsc.org/en/events/2026-championnat-r1-baseball/teams/42023/?tab=roster#x',
      ref,
    ],
  ])('accepte l’adresse d’une page d’équipe %s', (url, expected) =>
    expect(parseTeamPageUrl(url)).toEqual(expected),
  );

  it.each([
    'http://ffbs.wbsc.org/fr/events/x/teams/1',
    'https://ffbs.wbsc.org.evil.fr/fr/events/x/teams/1',
    'https://user@ffbs.wbsc.org/fr/events/x/teams/1',
    'https://ffbs.wbsc.org:8443/fr/events/x/teams/1',
    'https://ffbs.wbsc.org/fr/events/2026-championnat-r1/standings',
    'https://www.wbsc.org/fr/events/x/teams/1',
    'https://ffbs.wbsc.org/fr/events/x/teams/1/players/2',
    'pas une adresse',
  ])('refuse %s', (url) => expect(parseTeamPageUrl(url)).toBeNull());
});

describe('constructeurs d’adresses', () => {
  it('construit les pages en français', () => {
    expect(teamPageUrl(ref).href).toBe(
      'https://ffbs.wbsc.org/fr/events/2026-championnat-r1-baseball/teams/42023',
    );
    expect(playerPageUrl(ref, '309671').pathname).toBe(
      '/fr/events/2026-championnat-r1-baseball/teams/42023/players/309671',
    );
  });

  it('construit les adresses de l’API du site', () => {
    expect(careerUrl('4318207', '14', 'FRA-CHAMP-LIGUE').href).toBe(
      'https://ffbs.wbsc.org/api/v1/player/stats?pId=4318207&lang=fr&tab=career&fedId=14&eventCategory=FRA-CHAMP-LIGUE',
    );
    expect(gameLogsUrl('4318207', '14', '3499').href).toBe(
      'https://ffbs.wbsc.org/api/v1/player/stats?pId=4318207&lang=fr&tab=gameLogs&fedId=14&eventId=3499&roundId=all',
    );
    expect(eventStatsUrl('2026-x', 'players', 'batting').href).toBe(
      'https://ffbs.wbsc.org/api/v1/stats/events/2026-x/index?section=players&stats-section=batting&language=fr',
    );
    expect(eventStatsUrl('2026-x', 'teams', 'fielding').search).toBe(
      '?section=teams&stats-section=fielding&language=fr',
    );
  });
});

describe('appels bornés', () => {
  it('borne l’appel à 5 s, sans suivre de redirection, avec un User-Agent du club', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetchSpy);
    await expect(fetchWbscText(teamPageUrl(ref), 'team')).resolves.toBe('ok');
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [
      URL | string,
      RequestInit,
    ];
    expect(String(url)).toBe(teamPageUrl(ref).href);
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(WBSC_FETCH_TIMEOUT_MS).toBe(5_000);
    expect(new Headers(init.headers).get('user-agent')).toBe(WBSC_USER_AGENT);
  });

  it('traite un 404 comme « not-found », un 302, un 503 ou une coupure comme « unreachable »', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const url = teamPageUrl(ref);
    const key = url.pathname + url.search;
    const cases: [Response | (() => never), string][] = [
      [new Response('', { status: 404 }), 'not-found'],
      [
        new Response('', { status: 302, headers: { location: '/x' } }),
        'unreachable',
      ],
      [new Response('', { status: 503 }), 'unreachable'],
      [
        () => {
          throw new TypeError('network');
        },
        'unreachable',
      ],
    ];
    for (const [route, failure] of cases) {
      const fake = fakeWbsc({ [key]: route });
      await expect(fetchWbscText(url, 'team')).rejects.toMatchObject({
        name: 'WbscError',
        failure,
      });
      fake.restore();
    }
  });

  it('n’ouvre pas le corps d’une réponse en erreur', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const body = endlessBody();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body.stream, { status: 503 })),
    );

    await expect(fetchWbscText(teamPageUrl(ref), 'team')).rejects.toMatchObject(
      { failure: 'unreachable' },
    );
    expect(body.cancelled()).toBe(true);
    expect(body.bytesSent()).toBe(0);
  });

  it('refuse en « format » une réponse annoncée au-delà de 2 Mo, sans la lire', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(WBSC_MAX_BODY_BYTES).toBe(2 * 1024 * 1024);
    const body = endlessBody();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(body.stream, {
            headers: { 'content-length': String(WBSC_MAX_BODY_BYTES + 1) },
          }),
      ),
    );

    await expect(fetchWbscText(teamPageUrl(ref), 'team')).rejects.toMatchObject(
      { failure: 'format' },
    );
    expect(body.cancelled()).toBe(true);
    expect(body.bytesSent()).toBe(0);
  });

  it('cesse de lire en « format » un corps qui dépasse 2 Mo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const body = endlessBody();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body.stream)),
    );

    await expect(fetchWbscJson(teamPageUrl(ref), 'team')).rejects.toMatchObject(
      { failure: 'format' },
    );
    expect(body.cancelled()).toBe(true);
    expect(body.bytesSent()).toBeLessThanOrEqual(
      WBSC_MAX_BODY_BYTES + 2 * CHUNK_BYTES,
    );
  });

  it('lit en entier un corps de 2 Mo tout juste, découpé en morceaux', async () => {
    const text = 'é'.repeat(WBSC_MAX_BODY_BYTES / 2);
    const bytes = new TextEncoder().encode(text);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Splits inside a two-byte character on purpose.
        for (let i = 0; i < bytes.length; i += 333_333) {
          controller.enqueue(bytes.slice(i, i + 333_333));
        }
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(stream)),
    );

    await expect(fetchWbscText(teamPageUrl(ref), 'team')).resolves.toBe(text);
  });

  it('lit un JSON, et refuse un JSON illisible en « format »', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const url = careerUrl('1', '14', 'L');
    const key = url.pathname + url.search;
    let fake = fakeWbsc({ [key]: '{"a":1}' });
    await expect(fetchWbscJson(url, 'career')).resolves.toEqual({ a: 1 });
    fake.restore();
    fake = fakeWbsc({ [key]: '<html>' });
    await expect(fetchWbscJson(url, 'career')).rejects.toMatchObject({
      failure: 'format',
    });
    fake.restore();
  });

  it('ne journalise jamais le corps d’une erreur du site', async () => {
    const errorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const url = teamPageUrl(ref);
    const fake = fakeWbsc({
      [url.pathname + url.search]: new Response('SECRET-BODY', { status: 500 }),
    });
    await expect(fetchWbscText(url, 'team')).rejects.toBeInstanceOf(WbscError);
    fake.restore();
    const fake2 = fakeWbsc({
      [url.pathname + url.search]: new Response('SECRET-BODY{', {
        status: 200,
      }),
    });
    await expect(fetchWbscJson(url, 'team')).rejects.toBeInstanceOf(WbscError);
    fake2.restore();
    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('SECRET-BODY');
  });

  it('refuse d’appeler un autre hôte que ffbs.wbsc.org', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(
      fetchWbscText(new URL('https://example.org/'), 't'),
    ).rejects.toMatchObject({ failure: 'format' });
    await expect(
      fetchWbscJson(new URL('http://ffbs.wbsc.org/x'), 't'),
    ).rejects.toMatchObject({ failure: 'format' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('fakeWbsc', () => {
  it('sert les fixtures, enregistre les appels et répond 404 aux inconnus', async () => {
    const url = careerUrl('4318207', '14', 'FRA-CHAMP-LIGUE');
    const fake = fakeWbsc({
      [url.pathname + url.search]: fixture('career-baseball.json'),
    });
    await expect(fetchWbscJson(url, 'career')).resolves.toBeDefined();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(fetchWbscText(teamPageUrl(ref), 't')).rejects.toMatchObject({
      failure: 'not-found',
    });
    expect(fake.calls).toHaveLength(2);
    fake.restore();
  });
});

describe('safeWbscLink', () => {
  it.each([
    ['javascript:alert(1)', null],
    ['https://evil.fr/x', null],
    [
      '/fr/events/x/box-score/1',
      'https://ffbs.wbsc.org/fr/events/x/box-score/1',
    ],
    ['https://www.wbsc.org/fr/player/1', 'https://www.wbsc.org/fr/player/1'],
    ['http://www.wbsc.org/x', null],
    ['https://ffbs.wbsc.org/events/x', 'https://ffbs.wbsc.org/events/x'],
    ['https://user@www.wbsc.org/x', null],
  ])(
    'ne garde un lien %s que s’il pointe en https vers les hôtes du site',
    (href, kept) => expect(safeWbscLink(href)).toBe(kept),
  );
});
