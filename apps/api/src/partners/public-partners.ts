import type { PublicPartnerDto } from '@pumas/shared-contracts';
import {
  readEdgeCache,
  writeEdgeCache,
  type EdgeCache,
} from '../http/edge-cache';
import { PartnerRepository } from './partners';

/**
 * Public partners list (DF-019, DT-058): the display-ordered D1 rows, without
 * their internal `id`. The outcome is kept in the edge cache like the public
 * documents: a success `PUBLIC_PARTNERS_CACHE_TTL_SECONDS`, a failure
 * `PUBLIC_PARTNERS_FAILURE_TTL_SECONDS`; an unreadable cache is treated as
 * absent.
 */

export const PUBLIC_PARTNERS_CACHE_TTL_SECONDS = 300;
export const PUBLIC_PARTNERS_FAILURE_TTL_SECONDS = 60;
/** Browser window for the list (the edge entry may already be older). */
export const PUBLIC_PARTNERS_BROWSER_TTL_SECONDS = 60;
/** Browser window for one logo (its file name changes with the logo). */
export const PARTNER_LOGO_BROWSER_TTL_SECONDS = 86_400;

const LABEL = 'Partenaires publics';

export type PublicPartnersResult =
  | { readonly kind: 'ok'; readonly partners: readonly PublicPartnerDto[] }
  | { readonly kind: 'unavailable' };

/** Cache key under the request's origin, outside any real route. */
export function partnersCacheKey(origin: string): string {
  return `${origin}/__cache/partners/v1`;
}

function parseOutcome(raw: string): PublicPartnersResult | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const outcome = parsed as { kind?: unknown; partners?: unknown };
  if (outcome.kind === 'unavailable') return { kind: 'unavailable' };
  if (outcome.kind === 'ok' && Array.isArray(outcome.partners)) {
    return { kind: 'ok', partners: outcome.partners as PublicPartnerDto[] };
  }
  return null;
}

async function readDatabase(db: D1Database): Promise<PublicPartnersResult> {
  try {
    const partners = await new PartnerRepository(db).list();
    return {
      kind: 'ok',
      partners: partners.map(({ name, url, group, logoFileName }) => ({
        name,
        url,
        group,
        logoFileName,
      })),
    };
  } catch (cause) {
    console.error(`${LABEL}: lecture D1 en échec`, cause);
    return { kind: 'unavailable' };
  }
}

/** The partners in display order; outcome cached briefly. */
export async function listPublicPartners(
  db: D1Database,
  cache: EdgeCache | null,
): Promise<PublicPartnersResult> {
  const cached =
    cache === null ? null : await readEdgeCache(cache, parseOutcome, LABEL);
  if (cached !== null) return cached;
  const outcome = await readDatabase(db);
  if (cache !== null) {
    const ttl =
      outcome.kind === 'ok'
        ? PUBLIC_PARTNERS_CACHE_TTL_SECONDS
        : PUBLIC_PARTNERS_FAILURE_TTL_SECONDS;
    await writeEdgeCache(cache, outcome, ttl, LABEL);
  }
  return outcome;
}
