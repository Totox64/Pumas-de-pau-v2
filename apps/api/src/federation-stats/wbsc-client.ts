import type { StatFamily } from '@pumas/shared-contracts';

/**
 * Guarded outbound calls to the federation site and its URLs.
 *
 * - Calls only go to `WBSC_ORIGIN`; any other origin is refused unsent.
 * - A redirect is never followed (a 3xx is a failure), every call is bounded
 *   by `WBSC_FETCH_TIMEOUT_MS` and identifies the club.
 * - A site response body is never relayed nor logged: only the step and the
 *   HTTP status or error class are.
 */

export const WBSC_FETCH_TIMEOUT_MS = 5_000;
export const WBSC_ORIGIN = 'https://ffbs.wbsc.org';
/** Hosts a kept link may point to (never called). */
export const WBSC_LINK_HOSTS = ['ffbs.wbsc.org', 'www.wbsc.org'] as const;
export const WBSC_USER_AGENT = 'PumasDePau-stats/1.0';

export type WbscFailure = 'unreachable' | 'not-found' | 'format';

export class WbscError extends Error {
  constructor(
    readonly failure: WbscFailure,
    step: string,
  ) {
    super(`wbsc: ${step} ${failure}`);
    this.name = 'WbscError';
  }
}

export interface TeamPageRef {
  readonly eventSlug: string;
  readonly wbscTeamId: string;
}

const TEAM_PAGE_PATH =
  /^\/[a-z]{2}\/events\/([a-z0-9-]+)\/teams\/(\d{1,9})\/?$/;

/** Team page address pasted by the board; query and hash are ignored. */
export function parseTeamPageUrl(input: string): TeamPageRef | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'ffbs.wbsc.org' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== ''
  ) {
    return null;
  }
  const match = TEAM_PAGE_PATH.exec(url.pathname);
  if (!match) return null;
  return { eventSlug: match[1], wbscTeamId: match[2] };
}

function site(path: string, query?: Record<string, string>): URL {
  const url = new URL(path, WBSC_ORIGIN);
  if (query) url.search = new URLSearchParams(query).toString();
  return url;
}

export function teamPageUrl(ref: TeamPageRef): URL {
  return site(`/fr/events/${ref.eventSlug}/teams/${ref.wbscTeamId}`);
}

export function playerPageUrl(ref: TeamPageRef, siteRowId: string): URL {
  return site(
    `/fr/events/${ref.eventSlug}/teams/${ref.wbscTeamId}/players/${encodeURIComponent(siteRowId)}`,
  );
}

export function careerUrl(
  globalPlayerId: string,
  fedId: string,
  level: string,
): URL {
  return site('/api/v1/player/stats', {
    pId: globalPlayerId,
    lang: 'fr',
    tab: 'career',
    fedId,
    eventCategory: level,
  });
}

export function gameLogsUrl(
  globalPlayerId: string,
  fedId: string,
  eventId: string,
): URL {
  return site('/api/v1/player/stats', {
    pId: globalPlayerId,
    lang: 'fr',
    tab: 'gameLogs',
    fedId,
    eventId,
    roundId: 'all',
  });
}

export function eventStatsUrl(
  eventSlug: string,
  section: 'players' | 'teams',
  family: StatFamily,
): URL {
  return site(`/api/v1/stats/events/${encodeURIComponent(eventSlug)}/index`, {
    section,
    'stats-section': family,
    language: 'fr',
  });
}

/** One bounded call; returns the 2xx response or throws a `WbscError`. */
async function call(url: URL, step: string): Promise<Response> {
  if (url.origin !== WBSC_ORIGIN) {
    console.error(`wbsc: ${step} hôte refusé`);
    throw new WbscError('format', step);
  }
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'user-agent': WBSC_USER_AGENT },
      redirect: 'manual',
      signal: AbortSignal.timeout(WBSC_FETCH_TIMEOUT_MS),
    });
  } catch (cause) {
    console.error(
      `wbsc: ${step} injoignable`,
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    throw new WbscError('unreachable', step);
  }
  if (!response.ok) {
    console.error(`wbsc: ${step} refusé`, response.status);
    throw new WbscError(
      response.status === 404 ? 'not-found' : 'unreachable',
      step,
    );
  }
  return response;
}

export async function fetchWbscText(url: URL, step: string): Promise<string> {
  const response = await call(url, step);
  try {
    return await response.text();
  } catch (cause) {
    console.error(
      `wbsc: ${step} lecture interrompue`,
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    throw new WbscError('unreachable', step);
  }
}

export async function fetchWbscJson(url: URL, step: string): Promise<unknown> {
  const text = await fetchWbscText(url, step);
  try {
    return JSON.parse(text);
  } catch (cause) {
    console.error(
      `wbsc: ${step} réponse illisible`,
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    throw new WbscError('format', step);
  }
}

/** Absolute `https:` link on a site host, or `null` (never a credentialed URL). */
export function safeWbscLink(
  href: string,
  base: string = WBSC_ORIGIN,
): string | null {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== '' ||
    !(WBSC_LINK_HOSTS as readonly string[]).includes(url.hostname)
  ) {
    return null;
  }
  return url.href;
}
