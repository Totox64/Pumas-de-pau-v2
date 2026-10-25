import { Hono } from 'hono';
import {
  SOCIAL_ERROR_CODES,
  type SocialPostsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import {
  loadSocialPosts,
  socialCacheKey,
  SOCIAL_BROWSER_TTL_SECONDS,
  type SocialCache,
} from '../social/feed';

/**
 * Social networks relay (`GET /social/posts`): the club's own Facebook and
 * Instagram posts, read through Meta server side (`social/feed.ts`) and
 * served as one feed. **Public**, like the rest of the showcase: it relays
 * content the club already made public on its own networks and reads no
 * application data. Browser caching stays short (1 min) on top of the
 * edge cache window.
 */

/**
 * The Workers edge cache, keyed under the request's origin. Absent outside
 * the Workers runtime (unit tests); inactive on `*.workers.dev` hostnames,
 * where every call then reaches Meta.
 */
function edgeCache(requestUrl: string): SocialCache | null {
  if (typeof caches === 'undefined') return null;
  // The Node typings loaded for the tooling shadow the Workers declaration
  // of `caches.default`; the Workers runtime always provides it.
  const workerCaches = caches as CacheStorage & { readonly default: Cache };
  return {
    store: workerCaches.default,
    key: socialCacheKey(new URL(requestUrl).origin),
  };
}

export const socialRoute = new Hono<AppEnv>().get(
  '/social/posts',
  async (c) => {
    const result = await loadSocialPosts(c.env, edgeCache(c.req.url));
    switch (result.kind) {
      case 'not-configured':
        return error(
          c,
          503,
          SOCIAL_ERROR_CODES.NOT_CONFIGURED,
          'Le relais des réseaux sociaux n’est pas configuré.',
        );
      case 'unavailable':
        return error(
          c,
          502,
          SOCIAL_ERROR_CODES.UPSTREAM_UNAVAILABLE,
          'Les réseaux sociaux ne répondent pas, réessayez plus tard.',
        );
      case 'ok': {
        const body: SocialPostsResponse = { posts: result.posts };
        c.header(
          'cache-control',
          `public, max-age=${SOCIAL_BROWSER_TTL_SECONDS}`,
        );
        return c.json(body);
      }
    }
  },
);
