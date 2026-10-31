/**
 * Social networks relay contract (`GET /social/posts`): the club's own
 * Facebook Page posts and Instagram media, read server side through the Meta
 * Graph API and served as one normalised feed. Public endpoint: the content
 * is what the club itself publishes.
 */

export type SocialNetwork = 'facebook' | 'instagram';

/** Where a post can be read on one network. */
export interface SocialLink {
  readonly network: SocialNetwork;
  /** Permanent link to the post on facebook.com / instagram.com. */
  readonly permalink: string;
}

/**
 * One post as served to the front end. A post published on both networks
 * (cross-post) is served once, with one link per network.
 */
export interface SocialPost {
  /** Meta identifier of the post or media the content is taken from. */
  readonly id: string;
  /** Publication instant, ISO 8601 UTC. */
  readonly publishedAt: string;
  /** First non-empty line of the text, truncated to `SOCIAL_TITLE_MAX_LENGTH`
   * characters. */
  readonly title: string;
  /** Text after the title line (may be empty). */
  readonly text: string;
  /** Images served by Meta's CDN, in display order (album photos, carousel
   * items, a video's poster frame); empty when the post has none. */
  readonly images: readonly string[];
  /** One link per network the post was published on, Facebook first. */
  readonly links: readonly SocialLink[];
}

/** `GET /social/posts` response: most recent first, cross-posts merged. */
export interface SocialPostsResponse {
  readonly posts: readonly SocialPost[];
}

export const SOCIAL_ERROR_CODES = {
  /** Invalid query parameter, e.g. `limit` (400). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** No Meta access token on this environment (503). */
  NOT_CONFIGURED: 'SOCIAL_NOT_CONFIGURED',
  /** Meta refused or did not answer (502). */
  UPSTREAM_UNAVAILABLE: 'SOCIAL_UPSTREAM_UNAVAILABLE',
} as const;

export type SocialErrorCode =
  (typeof SOCIAL_ERROR_CODES)[keyof typeof SOCIAL_ERROR_CODES];

/** Upper bound of a derived title, in characters (code points), ellipsis
 * included. */
export const SOCIAL_TITLE_MAX_LENGTH = 80;

/** Upper bound of the `limit` query parameter of `GET /social/posts`. */
export const SOCIAL_POSTS_LIMIT_MAX = 40;
