import { isHelloAssoUrl, type PublicShopDto } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import {
  fetchAccessToken,
  fetchFormDetail,
  fetchPublicForms,
  HELLOASSO_FORMS_PAGE_SIZE,
  helloAssoConfig,
  HelloAssoUpstreamError,
  isAhead,
  isPast,
  readHelloAssoDate,
  unexpectedPayload,
  type HelloAssoConfig,
  type HelloAssoDate,
  type HelloAssoFormSummary,
} from '../helloasso/client';
import { KvWriteBreaker } from '../helloasso/kv-write-breaker';

/**
 * Shop relay (DT-057): picks the club's most recent open HelloAsso shop and
 * keeps the outcome in KV (`CACHE`) so a page opened by many visitors costs
 * HelloAsso one series of calls per window. Client and failure rules are
 * shared with the registration relay (DT-055).
 *
 * - A success (open or closed) is kept `SHOP_CACHE_TTL_SECONDS`, brought
 *   forward to the end of sales (or of the listing), or to the start of sales
 *   of a newer shop not yet on sale, when that comes sooner (never under the
 *   60 s KV minimum): the page never announces a past end date and a
 *   scheduled shop appears on time.
 * - A transient failure is kept `SHOP_FAILURE_TTL_SECONDS`; any other
 *   failure (refused credentials, unexpected format, unusable shop) is kept
 *   as long as a success: retrying sooner would not change the answer.
 * - An unreadable or unwritable KV is `unavailable`: an unreadable one never
 *   falls through to HelloAsso, and after a failed write HelloAsso is not
 *   called for `SHOP_FAILURE_TTL_SECONDS` (a broken cache must not turn
 *   every visit into HelloAsso calls).
 */

export const SHOP_CACHE_KEY = 'shop:v1';
export const SHOP_CACHE_TTL_SECONDS = 3600;
export const SHOP_FAILURE_TTL_SECONDS = 300;
/** Browser cache window: the KV entry served may already be older. */
export const SHOP_BROWSER_TTL_SECONDS = 60;

/** After a KV write failure, no HelloAsso call for 5 min. */
const breaker = new KvWriteBreaker(SHOP_FAILURE_TTL_SECONDS * 1000);

/** Test-only: clears the KV write-failure breaker. */
export function resetShopBreakerForTests(): void {
  breaker.reset();
}

/** Minimum `expirationTtl` accepted by KV. */
const KV_MINIMUM_TTL_SECONDS = 60;

export type ShopResult =
  | { readonly kind: 'ok'; readonly body: PublicShopDto }
  /** No HelloAsso credentials or organization on this environment. */
  | { readonly kind: 'not-configured' }
  /** HelloAsso refused, did not answer, or sent something unusable. */
  | { readonly kind: 'unavailable' };

type CachedOutcome = Extract<ShopResult, { kind: 'ok' | 'unavailable' }>;

interface Outcome {
  readonly result: CachedOutcome;
  readonly ttlSeconds: number;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseOutcome(raw: string): CachedOutcome | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(parsed)) return null;
  if (parsed['kind'] === 'unavailable') return { kind: 'unavailable' };
  const body = parsed['body'];
  if (parsed['kind'] !== 'ok' || !isObject(body)) return null;
  if (body['status'] === 'closed') {
    return { kind: 'ok', body: { status: 'closed' } };
  }
  if (body['status'] === 'open' && isObject(body['shop'])) {
    return { kind: 'ok', body: body as unknown as PublicShopDto };
  }
  return null;
}

type SluggedForm = HelloAssoFormSummary & { readonly formSlug: string };

function hasSlug(form: HelloAssoFormSummary): form is SluggedForm {
  return form.formSlug !== null && form.formSlug !== '';
}

interface Dated {
  readonly form: SluggedForm;
  readonly slug: string;
  readonly createdAt: number | null;
}

/** Most recent first; no readable creation date last; ties by slug. */
function byRecency(a: Dated, b: Dated): number {
  if (a.createdAt !== b.createdAt) {
    if (a.createdAt === null) return 1;
    if (b.createdAt === null) return -1;
    return b.createdAt - a.createdAt;
  }
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/**
 * Public forms with a slug, in selection order. An unreadable creation date
 * only orders: it counts as absent.
 */
function selectionOrder(forms: readonly HelloAssoFormSummary[]): SluggedForm[] {
  return forms
    .filter(
      (form): form is SluggedForm => form.state === 'Public' && hasSlug(form),
    )
    .map((form): Dated => {
      const created = readHelloAssoDate(form.createdAt);
      return {
        form,
        slug: form.formSlug,
        createdAt: created instanceof Date ? created.getTime() : null,
      };
    })
    .sort(byRecency)
    .map(({ form }) => form);
}

/** Earliest read instant of the two (absent or unreadable ones ignored). */
function earliest(a: HelloAssoDate, b: HelloAssoDate): Date | null {
  if (!(a instanceof Date)) return b instanceof Date ? b : null;
  if (!(b instanceof Date)) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

/** The selected shop breaks a business rule (title, urls): not served. */
class UnusableShopError extends Error {
  constructor() {
    super('unusable shop');
    this.name = 'UnusableShopError';
  }
}

interface Selection {
  readonly body: PublicShopDto;
  /** When the answer may change: end of sales, or a newer shop's start. */
  readonly changesAt: Date | null;
}

/**
 * First form on sale in selection order, as served; `closed` when none is.
 * An unreadable date fails the read only when it decides whether the form
 * reached is open: a readable bound that already closes it wins.
 */
async function selectShop(
  config: HelloAssoConfig,
  token: string,
  now: Date,
): Promise<Selection> {
  const listing = await fetchPublicForms(config, token, 'Shop');
  // Only the first page is read and HelloAsso does not guarantee its order: a
  // full page may leave the newest shop out, so make it visible in the logs.
  if (listing.length >= HELLOASSO_FORMS_PAGE_SIZE) {
    console.error(
      `shop: page de ${HELLOASSO_FORMS_PAGE_SIZE} boutiques pleine, la plus récente peut manquer`,
    );
  }
  const forms = selectionOrder(listing);
  // Earliest start of a newer shop skipped as not yet on sale.
  let nextStart: Date | null = null;
  for (const form of forms) {
    const listEnd = readHelloAssoDate(form.endDate);
    // Already ended: skipped without reading its detail.
    if (isPast(listEnd, now)) continue;
    const detail = await fetchFormDetail(config, token, 'Shop', form.formSlug);
    const start = readHelloAssoDate(detail.saleStartDate);
    const end = readHelloAssoDate(detail.saleEndDate);
    if (isAhead(start, now)) {
      nextStart = earliest(nextStart, start);
      continue;
    }
    if (isPast(end, now)) continue;
    if (start === 'unreadable' || end === 'unreadable') {
      throw unexpectedPayload('détail');
    }
    if (listEnd === 'unreadable') throw unexpectedPayload('liste');
    const { title, url, widgetFullUrl } = form;
    const sandbox = config.sandbox;
    if (
      title === null ||
      title.trim() === '' ||
      !isHelloAssoUrl(url, { sandbox }) ||
      !isHelloAssoUrl(widgetFullUrl, { sandbox })
    ) {
      throw new UnusableShopError();
    }
    return {
      body: {
        status: 'open',
        shop: {
          title,
          url,
          widgetUrl: widgetFullUrl,
          ...(end === null ? {} : { salesEndAt: end.toISOString() }),
        },
      },
      changesAt: earliest(earliest(end, listEnd), nextStart),
    };
  }
  return { body: { status: 'closed' }, changesAt: nextStart };
}

/** Error class only: never a message, which could carry data. */
function errorName(cause: unknown): string {
  return cause instanceof Error ? cause.name : 'erreur inconnue';
}

function successTtl(changesAt: Date | null, now: Date): number {
  if (changesAt === null) return SHOP_CACHE_TTL_SECONDS;
  const untilChange = Math.floor((changesAt.getTime() - now.getTime()) / 1000);
  return Math.max(
    KV_MINIMUM_TTL_SECONDS,
    Math.min(SHOP_CACHE_TTL_SECONDS, untilChange),
  );
}

async function readHelloAsso(
  config: HelloAssoConfig,
  now: Date,
): Promise<Outcome> {
  try {
    const token = await fetchAccessToken(config);
    const { body, changesAt } = await selectShop(config, token, now);
    return {
      result: { kind: 'ok', body },
      ttlSeconds: successTtl(changesAt, now),
    };
  } catch (cause) {
    if (cause instanceof UnusableShopError) {
      console.error('shop: boutique retenue inutilisable');
      return {
        result: { kind: 'unavailable' },
        ttlSeconds: SHOP_CACHE_TTL_SECONDS,
      };
    }
    // Upstream errors are already logged by the client.
    if (cause instanceof HelloAssoUpstreamError) {
      return {
        result: { kind: 'unavailable' },
        ttlSeconds: cause.persistent
          ? SHOP_CACHE_TTL_SECONDS
          : SHOP_FAILURE_TTL_SECONDS,
      };
    }
    // Anything else (a bug or an unforeseen payload): a kept failure rather
    // than a 500 every visitor would replay. Only the class is logged.
    console.error('shop: projection impossible', errorName(cause));
    return {
      result: { kind: 'unavailable' },
      ttlSeconds: SHOP_CACHE_TTL_SECONDS,
    };
  }
}

/** The open shop (or its absence), read from KV or else from HelloAsso. */
export async function loadShop(
  env: Bindings,
  now: Date = new Date(),
): Promise<ShopResult> {
  const config = helloAssoConfig(env);
  if (config === null) return { kind: 'not-configured' };

  try {
    const raw = await env.CACHE.get(SHOP_CACHE_KEY);
    if (raw !== null) {
      const cached = parseOutcome(raw);
      if (cached !== null) return cached;
      console.error('shop: cache invalide, ignoré');
    }
  } catch (cause) {
    console.error('shop: cache illisible', errorName(cause));
    return { kind: 'unavailable' };
  }
  if (breaker.isOpen(now)) return { kind: 'unavailable' };

  const { result, ttlSeconds } = await readHelloAsso(config, now);
  try {
    await env.CACHE.put(SHOP_CACHE_KEY, JSON.stringify(result), {
      expirationTtl: ttlSeconds,
    });
  } catch (cause) {
    breaker.trip(now);
    console.error('shop: cache non écrit', errorName(cause));
    return { kind: 'unavailable' };
  }
  return result;
}
