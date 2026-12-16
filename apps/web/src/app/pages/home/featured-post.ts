import type { SocialPost } from '@pumas/shared-contracts';

export interface FeaturedPosts {
  main: SocialPost;
  secondary: readonly SocialPost[];
}

/**
 * Features the most recent post that has a picture (falling back to the most
 * recent one); the other posts keep the order they were received in.
 */
export function pickFeatured(
  posts: readonly SocialPost[],
): FeaturedPosts | null {
  if (posts.length === 0) return null;
  const withPicture = posts.findIndex((post) => post.images.length > 0);
  const index = withPicture === -1 ? 0 : withPicture;
  return {
    main: posts[index],
    secondary: posts.filter((_, i) => i !== index),
  };
}
