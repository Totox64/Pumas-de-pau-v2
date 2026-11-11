import { Hono } from 'hono';
import {
  SOCIAL_ERROR_CODES,
  SOCIAL_POSTS_LIMIT_MAX,
  type SocialPostsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { openEdgeCache } from '../http/edge-cache';
import { error } from '../http/responses';
import {
  loadSocialPosts,
  socialCacheKey,
  SOCIAL_BROWSER_TTL_SECONDS,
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
 * Parses the optional `limit` query parameter: a plain positive integer up
 * to `SOCIAL_POSTS_LIMIT_MAX`. `undefined` = absent, `null` = invalid.
 */
function parseLimit(raw: string | undefined): number | null | undefined {
  if (raw === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const limit = Number(raw);
  return limit <= SOCIAL_POSTS_LIMIT_MAX ? limit : null;
}

export const socialRoute = new Hono<AppEnv>().get(
  '/social/posts',
  async (c) => {
    const limit = parseLimit(c.req.query('limit'));
    if (limit === null) {
      return error(
        c,
        400,
        SOCIAL_ERROR_CODES.VALIDATION_ERROR,
        `Paramètre limit invalide (1 à ${SOCIAL_POSTS_LIMIT_MAX}).`,
      );
    }
    const result = await loadSocialPosts(
      c.env,
      openEdgeCache(c.req.url, socialCacheKey),
    );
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
        const body: SocialPostsResponse = {
          posts: result.posts.slice(0, limit),
        };
        c.header(
          'cache-control',
          `public, max-age=${SOCIAL_BROWSER_TTL_SECONDS}`,
        );
        return c.json(body);
      }
    }
  },
);
