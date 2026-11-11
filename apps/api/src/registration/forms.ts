import {
  isHelloAssoUrl,
  type PublicRegistrationDto,
  type PublicRegistrationFormDto,
} from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import {
  fetchAccessToken,
  fetchFormDetail,
  fetchPublicForms,
  helloAssoConfig,
  HelloAssoUpstreamError,
  isAhead,
  isPast,
  readHelloAssoDate,
  unexpectedPayload,
  type HelloAssoConfig,
  type HelloAssoFormDetail,
  type HelloAssoFormSummary,
} from '../helloasso/client';
import { KvWriteBreaker } from '../helloasso/kv-write-breaker';

/**
 * Selection and cache of the open HelloAsso membership forms (DT-055).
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

/** After a KV write failure, no HelloAsso call for 5 min. */
const breaker = new KvWriteBreaker(REGISTRATION_FAILURE_TTL_SECONDS * 1000);

/** Test-only: clears the KV write-failure breaker. */
export function resetRegistrationBreakerForTests(): void {
  breaker.reset();
}

/** A listed membership form with its sale window. */
export interface HelloAssoForm extends HelloAssoFormDetail {
  readonly formSlug: string;
  readonly title: string;
  readonly state: string | null;
  readonly url: string;
  readonly widgetFullUrl: string;
  readonly endDate: string | null;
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
  const open: PublicRegistrationFormDto[] = [];
  let closesAtMs: number | null = null;
  for (const form of forms) {
    if (form.state !== 'Public') continue;
    const saleStart = readHelloAssoDate(form.saleStartDate);
    const saleEnd = readHelloAssoDate(form.saleEndDate);
    const end = readHelloAssoDate(form.endDate);
    // An unreadable bound never closes a form by itself.
    if (isAhead(saleStart, now) || isPast(saleEnd, now) || isPast(end, now)) {
      continue;
    }
    if (saleStart === 'unreadable' || saleEnd === 'unreadable') {
      throw unexpectedPayload('détail');
    }
    if (end === 'unreadable') throw unexpectedPayload('liste');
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
      ...(saleEnd !== null && { salesEndAt: saleEnd.toISOString() }),
    });
    for (const bound of [saleEnd, end]) {
      if (bound === null) continue;
      closesAtMs = Math.min(closesAtMs ?? Infinity, bound.getTime());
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

type CompleteSummary = Omit<HelloAssoForm, keyof HelloAssoFormDetail>;

/** Every listed membership form must carry its slug, title and both URLs. */
function requireComplete(summary: HelloAssoFormSummary): CompleteSummary {
  const { formSlug, title, state, url, widgetFullUrl, endDate } = summary;
  if (
    formSlug === null ||
    title === null ||
    url === null ||
    widgetFullUrl === null
  ) {
    throw unexpectedPayload('liste');
  }
  return { formSlug, title, state, url, widgetFullUrl, endDate };
}

async function readFromHelloAsso(
  config: HelloAssoConfig,
  now: Date,
): Promise<{ body: PublicRegistrationDto; closesAtMs: number | null }> {
  const token = await fetchAccessToken(config);
  const summaries = (await fetchPublicForms(config, token, 'Membership')).map(
    requireComplete,
  );
  // Skip the detail call of forms that cannot be open; an unreadable
  // endDate stays a candidate so `selectOpenForms` decides on it.
  const candidates = summaries.filter(
    (summary) =>
      summary.state === 'Public' &&
      !isPast(readHelloAssoDate(summary.endDate), now),
  );
  const forms = await Promise.all(
    candidates.map(async (summary): Promise<HelloAssoForm> => {
      const detail = await fetchFormDetail(
        config,
        token,
        'Membership',
        summary.formSlug,
      );
      return { ...summary, ...detail };
    }),
  );
  const { forms: open, closesAtMs } = selectOpenForms(
    forms,
    now,
    config.sandbox,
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
  const config = helloAssoConfig(env);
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
  if (breaker.isOpen(now)) return { kind: 'unavailable' };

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
    breaker.trip(now);
    console.error(
      'registration: écriture KV impossible',
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    return { kind: 'unavailable' };
  }
  return entry;
}
