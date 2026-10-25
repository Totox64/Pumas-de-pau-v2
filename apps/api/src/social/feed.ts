import type { SocialPost } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import {
  fetchFacebookPosts,
  fetchInstagramMedia,
  MetaUpstreamError,
  type MetaConfig,
} from './meta-graph';
import { fromFacebookPost, fromInstagramMedia, mergeFeeds } from './normalize';

/**
 * Social feed relay: nothing persisted, Meta is read on demand and the
 * outcome kept in the Workers Cache API (`caches.default`, per point of
 * presence) so a page opened by many visitors costs Meta one pair of calls
 * per window, not one per visitor (Graph API hourly quota per token).
 *
 * - A complete read of both networks is kept `SOCIAL_CACHE_TTL_SECONDS`.
 * - A failure is kept `SOCIAL_FAILURE_TTL_SECONDS`: during a Meta outage or
 *   rate limiting, visitors do not each hit Meta again. A partial read is a
 *   failure, never served half empty.
 * - Best effort: an unreadable or unwritable cache never hides the feed.
 * - The Cache API writes nothing to KV, whose daily write quota is shared
 *   with the sessions (DT-002).
 */

export const SOCIAL_CACHE_TTL_SECONDS = 300;
export const SOCIAL_FAILURE_TTL_SECONDS = 60;

/** Browser cache window: kept short because the edge entry served may
 * already be up to `SOCIAL_CACHE_TTL_SECONDS` old. */
export const SOCIAL_BROWSER_TTL_SECONDS = 60;

/** Posts requested from each network on every refresh. */
export const SOCIAL_POSTS_PER_NETWORK = 20;

/** Subset of the Workers `Cache` the relay uses. */
export type SocialCacheStore = Pick<Cache, 'match' | 'put'>;

/** Where the outcome is cached; `null` when no cache is available. */
export interface SocialCache {
  readonly store: SocialCacheStore;
  readonly key: string;
}

/**
 * Cache key under the origin of the request, outside any real route.
 * Versioned: a change of the `SocialPost` shape bumps it, so a deploy never
 * serves the previous shape from the cache.
 */
export function socialCacheKey(origin: string): string {
  return `${origin}/__cache/social/posts/v3`;
}

export type SocialFeedResult =
  | { readonly kind: 'ok'; readonly posts: readonly SocialPost[] }
  /** No token or account id on this environment. */
  | { readonly kind: 'not-configured' }
  /** Meta refused, did not answer, or sent a payload the projection cannot
   * read, for at least one network. */
  | { readonly kind: 'unavailable' };

type CachedOutcome = Extract<SocialFeedResult, { kind: 'ok' | 'unavailable' }>;

function metaConfig(env: Bindings): MetaConfig | null {
  const accessToken = env.META_PAGE_ACCESS_TOKEN;
  const facebookPageId = env.META_FACEBOOK_PAGE_ID;
  const instagramAccountId = env.META_INSTAGRAM_ACCOUNT_ID;
  if (!accessToken || !facebookPageId || !instagramAccountId) return null;
  return { accessToken, facebookPageId, instagramAccountId };
}

function parseOutcome(raw: string): CachedOutcome | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const outcome = parsed as { kind?: unknown; posts?: unknown };
  if (outcome.kind === 'unavailable') return { kind: 'unavailable' };
  if (outcome.kind === 'ok' && Array.isArray(outcome.posts)) {
    return { kind: 'ok', posts: outcome.posts as SocialPost[] };
  }
  return null;
}

async function readCache(cache: SocialCache): Promise<CachedOutcome | null> {
  try {
    const hit = await cache.store.match(cache.key);
    if (hit === undefined) return null;
    const outcome = parseOutcome(await hit.text());
    if (outcome === null) console.error('social: cache invalide, ignoré');
    return outcome;
  } catch (cause) {
    console.error('social: cache illisible', cause);
    return null;
  }
}

async function writeCache(
  cache: SocialCache,
  outcome: CachedOutcome,
): Promise<void> {
  const ttl =
    outcome.kind === 'ok'
      ? SOCIAL_CACHE_TTL_SECONDS
      : SOCIAL_FAILURE_TTL_SECONDS;
  try {
    await cache.store.put(
      cache.key,
      new Response(JSON.stringify(outcome), {
        headers: {
          'content-type': 'application/json',
          'cache-control': `max-age=${ttl}`,
        },
      }),
    );
  } catch (cause) {
    console.error('social: cache non écrit', cause);
  }
}

function isPost(post: SocialPost | null): post is SocialPost {
  return post !== null;
}

async function readMeta(config: MetaConfig): Promise<CachedOutcome> {
  try {
    const [facebook, instagram] = await Promise.all([
      fetchFacebookPosts(config, SOCIAL_POSTS_PER_NETWORK),
      fetchInstagramMedia(config, SOCIAL_POSTS_PER_NETWORK),
    ]);
    return {
      kind: 'ok',
      posts: mergeFeeds(
        facebook.map(fromFacebookPost).filter(isPost),
        instagram.map(fromInstagramMedia).filter(isPost),
      ),
    };
  } catch (cause) {
    // Already logged by the client.
    if (cause instanceof MetaUpstreamError) return { kind: 'unavailable' };
    // A payload shape the projection does not expect (Meta format change):
    // a cached failure rather than a 500 that every visitor would replay.
    // Only the error class is logged, never Meta's content.
    console.error(
      'social: projection impossible',
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    return { kind: 'unavailable' };
  }
}

/** Both networks, merged and most recent first; outcome cached briefly. */
export async function loadSocialPosts(
  env: Bindings,
  cache: SocialCache | null,
): Promise<SocialFeedResult> {
  const config = metaConfig(env);
  if (config === null) return { kind: 'not-configured' };

  const cached = cache === null ? null : await readCache(cache);
  if (cached !== null) return cached;

  const outcome = await readMeta(config);
  if (cache !== null) await writeCache(cache, outcome);
  return outcome;
}
