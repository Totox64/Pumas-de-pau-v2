import {
  SOCIAL_TITLE_MAX_LENGTH,
  type SocialPost,
} from '@pumas/shared-contracts';
import {
  META_IMAGES_PER_POST,
  type FacebookAttachment,
  type FacebookPost,
  type InstagramChild,
  type InstagramMedia,
} from './meta-graph';

/**
 * Projection of the Meta Graph API payloads onto the shared `SocialPost`
 * contract. Pure functions: no network, no bindings.
 *
 * Meta's payloads are not validated by the client: an item missing a field
 * the contract requires (id, permalink, a readable date) is dropped here
 * (`null`) rather than failing the whole feed.
 *
 * `mergeFeeds` then composes the feed: a post published on both networks
 * (cross-post) is served once, with one link per network.
 */

/** Upper bound of the images kept per post (album, carousel). */
export const SOCIAL_IMAGES_PER_POST = META_IMAGES_PER_POST;

/** Cross-posts are published within seconds of each other; beyond this
 * gap, two posts are kept apart even with the same photo. */
export const CROSS_POST_WINDOW_MS = 10 * 60 * 1000;

const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, {
  granularity: 'grapheme',
});

/** User-perceived characters: a flag, a ZWJ family or a keycap is one. */
function graphemes(text: string): string[] {
  return Array.from(GRAPHEME_SEGMENTER.segment(text), (part) => part.segment);
}

/**
 * Posts have no title on either network: the first non-empty line stands
 * in for it, the rest of the text follows. A title longer than
 * `SOCIAL_TITLE_MAX_LENGTH` characters (graphemes, so an emoji is never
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
  const characters = graphemes(firstLine);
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

/** Present URLs, without duplicates, capped to `SOCIAL_IMAGES_PER_POST`. */
function imageList(urls: readonly (string | undefined)[]): string[] {
  const kept = urls.filter((url): url is string => Boolean(url));
  return [...new Set(kept)].slice(0, SOCIAL_IMAGES_PER_POST);
}

/** An album's photos, otherwise each attachment's own image, otherwise the
 * post's full picture. */
function facebookImages(post: FacebookPost): string[] {
  const attachments: readonly FacebookAttachment[] =
    post.attachments?.data ?? [];
  const urls = attachments.flatMap((attachment) => {
    const parts = attachment.subattachments?.data ?? [];
    return parts.length > 0
      ? parts.map((part) => part.media?.image?.src)
      : [attachment.media?.image?.src];
  });
  const images = imageList(urls);
  return images.length > 0 ? images : imageList([post.full_picture]);
}

/** A video is shown by its poster frame, never the video file. */
function instagramImage(item: InstagramChild): string | undefined {
  return item.media_type === 'VIDEO' ? item.thumbnail_url : item.media_url;
}

/** Each carousel item, otherwise the media's own image. */
function instagramImages(media: InstagramMedia): string[] {
  const items = imageList((media.children?.data ?? []).map(instagramImage));
  return items.length > 0 ? items : imageList([instagramImage(media)]);
}

export function fromFacebookPost(post: FacebookPost): SocialPost | null {
  const publishedAt = toIsoUtc(post.created_time);
  if (!post.id || !post.permalink_url || publishedAt === null) return null;
  return {
    id: post.id,
    publishedAt,
    ...splitTitle(post.message ?? post.story),
    images: facebookImages(post),
    links: [{ network: 'facebook', permalink: post.permalink_url }],
  };
}

export function fromInstagramMedia(media: InstagramMedia): SocialPost | null {
  const publishedAt = toIsoUtc(media.timestamp);
  if (!media.id || !media.permalink || publishedAt === null) return null;
  return {
    id: media.id,
    publishedAt,
    ...splitTitle(media.caption),
    images: instagramImages(media),
    links: [{ network: 'instagram', permalink: media.permalink }],
  };
}

/** File name of an image: the same photo keeps it on both CDNs, whatever
 * the host and the signed query. */
function imageKey(url: string): string {
  try {
    return new URL(url).pathname.split('/').pop() || url;
  } catch {
    return url;
  }
}

/** Letters and digits only, lower case: ignores emojis and punctuation. */
function comparableTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function gapMs(a: SocialPost, b: SocialPost): number {
  return Math.abs(Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
}

/**
 * Same post published on both networks: close in time and sharing a photo
 * file, or, without a shared photo, the same non-empty title.
 */
function isCrossPost(facebook: SocialPost, instagram: SocialPost): boolean {
  if (gapMs(facebook, instagram) > CROSS_POST_WINDOW_MS) return false;
  const keys = new Set(facebook.images.map(imageKey));
  if (instagram.images.some((url) => keys.has(imageKey(url)))) return true;
  const title = comparableTitle(facebook.title);
  return title !== '' && title === comparableTitle(instagram.title);
}

/** Content of the post with the most images (Facebook on a tie), earliest
 * publication instant, links of both. */
function combine(facebook: SocialPost, instagram: SocialPost): SocialPost {
  const base =
    instagram.images.length > facebook.images.length ? instagram : facebook;
  return {
    ...base,
    publishedAt:
      facebook.publishedAt < instagram.publishedAt
        ? facebook.publishedAt
        : instagram.publishedAt,
    links: [...facebook.links, ...instagram.links],
  };
}

/**
 * Both networks in one feed, cross-posts merged, most recent first. Pairs
 * are formed closest in time first, each post joining at most one other.
 * ISO 8601 UTC strings of the same format sort chronologically by plain
 * comparison.
 */
export function mergeFeeds(
  facebook: readonly SocialPost[],
  instagram: readonly SocialPost[],
): SocialPost[] {
  const candidates = facebook
    .flatMap((f) => instagram.map((i) => ({ f, i })))
    .filter(({ f, i }) => isCrossPost(f, i))
    .sort((a, b) => gapMs(a.f, a.i) - gapMs(b.f, b.i));
  const paired = new Set<SocialPost>();
  const merged: SocialPost[] = [];
  for (const { f, i } of candidates) {
    if (paired.has(f) || paired.has(i)) continue;
    paired.add(f);
    paired.add(i);
    merged.push(combine(f, i));
  }
  const single = [...facebook, ...instagram].filter((p) => !paired.has(p));
  return [...merged, ...single].sort((a, b) =>
    a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0,
  );
}
