import {
  isHelloAssoUrl,
  type PublicRegistrationDto,
  type PublicRegistrationFormDto,
} from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import {
  fetchAccessToken,
  fetchFormDetail,
  fetchMembershipForms,
  HELLOASSO_DEFAULT_API_BASE_URL,
  HELLOASSO_SANDBOX_API_HOST,
  HelloAssoUpstreamError,
  type HelloAssoConfig,
  type HelloAssoFormDetail,
  type HelloAssoFormSummary,
} from './helloasso';

/**
 * Selection and cache of the open HelloAsso membership forms (DT-054).
 * The result (success or failure) is kept in KV so that HelloAsso is read
 * at most once per window, whatever the traffic.
 */

export const REGISTRATION_CACHE_KEY = 'registration:v1';
/** Success and persistent failure. */
export const REGISTRATION_CACHE_TTL_SECONDS = 3600;
/** Lower bound of the success TTL when a form closes soon. */
const REGISTRATION_MIN_TTL_SECONDS = 60;

/** Transient failure: retried sooner. */
export const REGISTRATION_FAILURE_TTL_SECONDS = 300;
export const REGISTRATION_BROWSER_TTL_SECONDS = 60;

/**
 * Isolate-local breaker: after a KV write failure, HelloAsso is not called
 * again until this instant (epoch ms), so a broken cache cannot turn every
 * request into a HelloAsso read.
 */
let breakerUntilMs = 0;

/** Test-only: clears the KV write-failure breaker. */
export function resetRegistrationBreakerForTests(): void {
  breakerUntilMs = 0;
}

const ALLOWED_API_BASE_URLS: readonly string[] = [
  HELLOASSO_DEFAULT_API_BASE_URL,
  `https://${HELLOASSO_SANDBOX_API_HOST}`,
];

export interface HelloAssoForm
  extends HelloAssoFormSummary, HelloAssoFormDetail {}

/** Epoch ms, null when absent, NaN when unreadable. */
function parseDate(raw: string | null): number | null {
  return raw === null ? null : Date.parse(raw);
}

export interface OpenFormsSelection {
  /** Open forms, sorted by title (fr). */
  readonly forms: PublicRegistrationFormDto[];
  /** Nearest sale or validity end of the open forms (epoch ms), if any. */
  readonly closesAtMs: number | null;
}

/**
 * A form is open when it is public and `now` lies in its sale window and
 * before its validity end. A form closed by a readable bound is skipped
 * whatever its other dates. Throws `HelloAssoUpstreamError(true)` on a
 * refused host or an unreadable date of a form that may still be open.
 */
export function selectOpenForms(
  forms: readonly HelloAssoForm[],
  now: Date,
  sandbox: boolean,
): OpenFormsSelection {
  const nowMs = now.getTime();
  const open: PublicRegistrationFormDto[] = [];
  let closesAtMs: number | null = null;
  for (const form of forms) {
    if (form.state !== 'Public') continue;
    const saleStart = parseDate(form.saleStartDate);
    const saleEnd = parseDate(form.saleEndDate);
    const end = parseDate(form.endDate);
    // NaN compares false: an unreadable bound never closes a form by itself.
    if (saleStart !== null && saleStart > nowMs) continue;
    if (saleEnd !== null && saleEnd <= nowMs) continue;
    if (end !== null && end <= nowMs) continue;
    if ([saleStart, saleEnd, end].some(Number.isNaN)) {
      throw new HelloAssoUpstreamError(true);
    }
    if (
      !isHelloAssoUrl(form.url, { sandbox }) ||
      !isHelloAssoUrl(form.widgetFullUrl, { sandbox })
    ) {
      throw new HelloAssoUpstreamError(true);
    }
    open.push({
      slug: form.formSlug,
      title: form.title,
      url: form.url,
      widgetUrl: form.widgetFullUrl,
      ...(saleEnd !== null && {
        salesEndAt: new Date(saleEnd).toISOString(),
      }),
    });
    for (const bound of [saleEnd, end]) {
      if (bound !== null && (closesAtMs === null || bound < closesAtMs)) {
        closesAtMs = bound;
      }
    }
  }
  open.sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  return { forms: open, closesAtMs };
}

export type RegistrationResult =
  | { readonly kind: 'ok'; readonly body: PublicRegistrationDto }
  | { readonly kind: 'not-configured' }
  | { readonly kind: 'unavailable' };

type CachedRegistration =
  | { readonly kind: 'ok'; readonly body: PublicRegistrationDto }
  | { readonly kind: 'unavailable' };

function readConfig(env: Bindings): HelloAssoConfig | null {
  const clientId = env.HELLOASSO_CLIENT_ID;
  const clientSecret = env.HELLOASSO_CLIENT_SECRET;
  const organizationSlug = env.HELLOASSO_ORGANIZATION_SLUG;
  if (!clientId || !clientSecret || !organizationSlug) return null;
  const apiBaseUrl = (
    env.HELLOASSO_API_BASE_URL || HELLOASSO_DEFAULT_API_BASE_URL
  ).replace(/\/+$/, '');
  if (!ALLOWED_API_BASE_URLS.includes(apiBaseUrl)) {
    // The value is not echoed: it is configuration, but never trust it in logs.
    console.error('registration: HELLOASSO_API_BASE_URL refusée');
    return null;
  }
  return { clientId, clientSecret, organizationSlug, apiBaseUrl };
}

function isSandbox(apiBaseUrl: string): boolean {
  try {
    return new URL(apiBaseUrl).host === HELLOASSO_SANDBOX_API_HOST;
  } catch {
    return false;
  }
}

function parseCached(raw: string | null): CachedRegistration | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { kind, body } = value as { kind?: unknown; body?: unknown };
    if (kind === 'unavailable') return { kind };
    if (kind === 'ok' && typeof body === 'object' && body !== null) {
      const status = (body as { status?: unknown }).status;
      if (status === 'closed') return { kind, body: { status } };
      if (
        status === 'open' &&
        Array.isArray((body as { forms?: unknown }).forms)
      ) {
        return { kind, body: body as PublicRegistrationDto };
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function readFromHelloAsso(
  config: HelloAssoConfig,
  now: Date,
): Promise<{ body: PublicRegistrationDto; closesAtMs: number | null }> {
  const token = await fetchAccessToken(config);
  const summaries = await fetchMembershipForms(config, token);
  const nowMs = now.getTime();
  // Skip the detail call of forms that cannot be open; an unparseable
  // endDate stays a candidate so `selectOpenForms` reports it.
  const candidates = summaries.filter((summary) => {
    if (summary.state !== 'Public') return false;
    const end =
      summary.endDate === null ? Number.NaN : Date.parse(summary.endDate);
    return Number.isNaN(end) || end > nowMs;
  });
  const forms = await Promise.all(
    candidates.map(async (summary): Promise<HelloAssoForm> => {
      const detail = await fetchFormDetail(config, token, summary.formSlug);
      return { ...summary, ...detail };
    }),
  );
  const { forms: open, closesAtMs } = selectOpenForms(
    forms,
    now,
    isSandbox(config.apiBaseUrl),
  );
  const body: PublicRegistrationDto =
    open.length > 0 ? { status: 'open', forms: open } : { status: 'closed' };
  return { body, closesAtMs };
}

/**
 * Success TTL, capped so that no form is served after its close: at most
 * one hour, at most the time left before the nearest sale or validity end
 * of the open forms, at least 60 s (KV minimum).
 */
function successTtl(closesAtMs: number | null, now: Date): number {
  const ttl =
    closesAtMs === null
      ? REGISTRATION_CACHE_TTL_SECONDS
      : Math.min(
          REGISTRATION_CACHE_TTL_SECONDS,
          Math.floor((closesAtMs - now.getTime()) / 1000),
        );
  return Math.max(REGISTRATION_MIN_TTL_SECONDS, ttl);
}

export async function loadRegistration(
  env: Bindings,
  now: Date = new Date(),
): Promise<RegistrationResult> {
  const config = readConfig(env);
  if (!config) return { kind: 'not-configured' };

  let raw: string | null;
  try {
    raw = await env.CACHE.get(REGISTRATION_CACHE_KEY);
  } catch (cause) {
    console.error(
      'registration: lecture KV impossible',
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    return { kind: 'unavailable' };
  }
  const cached = parseCached(raw);
  if (cached) return cached;
  if (now.getTime() < breakerUntilMs) return { kind: 'unavailable' };

  let entry: CachedRegistration;
  let ttl = REGISTRATION_CACHE_TTL_SECONDS;
  try {
    const { body, closesAtMs } = await readFromHelloAsso(config, now);
    entry = { kind: 'ok', body };
    ttl = successTtl(closesAtMs, now);
  } catch (cause) {
    if (cause instanceof HelloAssoUpstreamError) {
      if (!cause.persistent) ttl = REGISTRATION_FAILURE_TTL_SECONDS;
    } else {
      console.error(
        'registration: erreur inattendue',
        cause instanceof Error ? cause.name : 'erreur inconnue',
      );
    }
    entry = { kind: 'unavailable' };
  }

  try {
    await env.CACHE.put(REGISTRATION_CACHE_KEY, JSON.stringify(entry), {
      expirationTtl: ttl,
    });
  } catch (cause) {
    breakerUntilMs = now.getTime() + REGISTRATION_FAILURE_TTL_SECONDS * 1000;
    console.error(
      'registration: écriture KV impossible',
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    return { kind: 'unavailable' };
  }
  return entry;
}
