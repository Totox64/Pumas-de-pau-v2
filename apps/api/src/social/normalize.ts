import {
  SOCIAL_TITLE_MAX_LENGTH,
  type SocialPost,
} from '@pumas/shared-contracts';
import type { FacebookPost, InstagramMedia } from './meta-graph';

/**
 * Projection of the Meta Graph API payloads onto the shared `SocialPost`
 * contract. Pure functions: no network, no bindings.
 *
 * Meta's payloads are not validated by the client: an item missing a field
 * the contract requires (id, permalink, a readable date) is dropped here
 * (`null`) rather than failing the whole feed.
 */

/**
 * Posts have no title on either network: the first non-empty line stands
 * in for it, the rest of the text follows. A title longer than
 * `SOCIAL_TITLE_MAX_LENGTH` characters (code points, so an emoji is never
 * cut in half) is cut with an ellipsis and the text then keeps the whole
 * original so nothing is lost.
 */
export function splitTitle(raw: string | undefined): {
  title: string;
  text: string;
} {
  const lines = (raw ?? '').split('\n');
  const index = lines.findIndex((line) => line.trim() !== '');
  if (index === -1) return { title: '', text: '' };
  const firstLine = lines[index].trim();
  const rest = lines
    .slice(index + 1)
    .join('\n')
    .trim();
  const characters = Array.from(firstLine);
  if (characters.length <= SOCIAL_TITLE_MAX_LENGTH) {
    return { title: firstLine, text: rest };
  }
  return {
    title: `${characters.slice(0, SOCIAL_TITLE_MAX_LENGTH - 1).join('')}…`,
    text: (raw ?? '').trim(),
  };
}

/** Meta timestamps come as `+0000`; normalised to ISO 8601 `Z`, `null`
 * when missing or unreadable. */
function toIsoUtc(metaTimestamp: string | undefined): string | null {
  if (!metaTimestamp) return null;
  const date = new Date(metaTimestamp);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function fromFacebookPost(post: FacebookPost): SocialPost | null {
  const publishedAt = toIsoUtc(post.created_time);
  if (!post.id || !post.permalink_url || publishedAt === null) return null;
  return {
    id: post.id,
    network: 'facebook',
    publishedAt,
    ...splitTitle(post.message ?? post.story),
    imageUrl: post.full_picture ?? null,
    permalink: post.permalink_url,
  };
}

export function fromInstagramMedia(media: InstagramMedia): SocialPost | null {
  const publishedAt = toIsoUtc(media.timestamp);
  if (!media.id || !media.permalink || publishedAt === null) return null;
  const image =
    media.media_type === 'VIDEO' ? media.thumbnail_url : media.media_url;
  return {
    id: media.id,
    network: 'instagram',
    publishedAt,
    ...splitTitle(media.caption),
    imageUrl: image ?? null,
    permalink: media.permalink,
  };
}

/** Both networks in one feed, most recent first. ISO 8601 UTC strings of
 * the same format sort chronologically by plain comparison. */
export function mergeFeeds(
  facebook: readonly SocialPost[],
  instagram: readonly SocialPost[],
): SocialPost[] {
  return [...facebook, ...instagram].sort((a, b) =>
    a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0,
  );
}
