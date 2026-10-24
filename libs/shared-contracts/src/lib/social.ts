/**
 * Social networks relay contract (`GET /social/posts`): the club's own
 * Facebook Page posts and Instagram media, read server side through the Meta
 * Graph API and served as one normalised feed. Public endpoint: the content
 * is what the club itself publishes.
 */

export type SocialNetwork = 'facebook' | 'instagram';

/** One post as served to the front end, whatever its network. */
export interface SocialPost {
  /** Meta identifier of the post or media. */
  readonly id: string;
  readonly network: SocialNetwork;
  /** Publication instant, ISO 8601 UTC. */
  readonly publishedAt: string;
  /** First non-empty line of the text, truncated to `SOCIAL_TITLE_MAX_LENGTH`
   * characters. */
  readonly title: string;
  /** Text after the title line (may be empty). */
  readonly text: string;
  /** Image served by Meta's CDN, `null` when the post has none. */
  readonly imageUrl: string | null;
  /** Permanent link to the post on facebook.com / instagram.com. */
  readonly permalink: string;
}

/** `GET /social/posts` response: most recent first, networks merged. */
export interface SocialPostsResponse {
  readonly posts: readonly SocialPost[];
}

export const SOCIAL_ERROR_CODES = {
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
