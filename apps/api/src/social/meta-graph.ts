/**
 * Minimal Meta Graph API client: the two read-only edges the relay needs
 * (Page posts, Instagram media), authenticated with the club's own
 * never-expiring Page access token.
 *
 * - The token travels in the `Authorization` header, never in the URL: a
 *   logged URL or a fetch error message can then never leak it.
 * - Meta's error bodies are never relayed nor logged verbatim (they may echo
 *   the token); only the HTTP status is kept.
 * - One bounded call per edge; nothing is retried here (the edge cache in
 *   `feed.ts` absorbs the load, the route maps failures to 502).
 * - Items are returned as Meta sent them; `normalize.ts` drops the
 *   incomplete ones.
 */

/** Meta retires each Graph API version about two years after its release:
 * bump it before then, or both edges answer an error (502). */
export const META_GRAPH_BASE_URL = 'https://graph.facebook.com/v26.0';

/** Upper bound of one Graph API call. */
export const META_FETCH_TIMEOUT_MS = 10_000;

/**
 * `GET /{page-id}/posts` item, as requested by `FACEBOOK_POST_FIELDS`. Typed
 * as optional where Meta may omit a field: `normalize.ts` drops incomplete
 * items.
 */
export interface FacebookPost {
  readonly id?: string;
  readonly message?: string;
  /** Automatic summary ("X added 3 photos") when the post has no message. */
  readonly story?: string;
  readonly created_time?: string;
  readonly permalink_url?: string;
  readonly full_picture?: string;
  readonly attachments?: { readonly data?: readonly FacebookAttachment[] };
}

/** Story attachment: a photo, a video (its poster frame) or an album whose
 * photos are the sub-attachments. */
export interface FacebookAttachment {
  readonly media_type?: string;
  readonly media?: { readonly image?: { readonly src?: string } };
  readonly subattachments?: {
    readonly data?: readonly FacebookAttachment[];
  };
}

/** `GET /{ig-user-id}/media` item, as requested by `INSTAGRAM_MEDIA_FIELDS`. */
export interface InstagramMedia {
  readonly id?: string;
  readonly caption?: string;
  readonly media_type?: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  readonly media_url?: string;
  /** Poster frame, only present for videos. */
  readonly thumbnail_url?: string;
  readonly permalink?: string;
  readonly timestamp?: string;
  /** Items of a `CAROUSEL_ALBUM`. */
  readonly children?: { readonly data?: readonly InstagramChild[] };
}

/** One item of an Instagram carousel. */
export type InstagramChild = Pick<
  InstagramMedia,
  'media_type' | 'media_url' | 'thumbnail_url'
>;

/** Images fetched per album or carousel; mirrors the cap applied by
 * `normalize.ts` so Meta does not send more than is kept. */
export const META_IMAGES_PER_POST = 10;

export interface MetaConfig {
  readonly accessToken: string;
  readonly facebookPageId: string;
  readonly instagramAccountId: string;
}

/** Why a Graph API call failed. */
export type MetaFailure = 'unreachable' | 'refused' | 'unexpected';

const FAILURE_LABELS: Record<MetaFailure, string> = {
  unreachable: 'injoignable',
  refused: 'refusé',
  unexpected: 'réponse inattendue',
};

/** Meta refused, timed out or answered something unusable. */
export class MetaUpstreamError extends Error {
  constructor(
    readonly edge: string,
    readonly failure: MetaFailure,
    /** HTTP status of the response, `null` on network error or timeout. */
    readonly status: number | null,
  ) {
    super(
      `meta: ${edge} ${FAILURE_LABELS[failure]}${status === null ? '' : ` (${status})`}`,
    );
    this.name = 'MetaUpstreamError';
  }
}

const FACEBOOK_POST_FIELDS = [
  'id',
  'message',
  'story',
  'created_time',
  'permalink_url',
  'full_picture',
  `attachments{media_type,media{image},subattachments.limit(${META_IMAGES_PER_POST}){media_type,media{image}}}`,
].join(',');

const INSTAGRAM_MEDIA_FIELDS = [
  'id',
  'caption',
  'media_type',
  'media_url',
  'thumbnail_url',
  'permalink',
  'timestamp',
  `children.limit(${META_IMAGES_PER_POST}){media_type,media_url,thumbnail_url}`,
].join(',');

async function readEdge<T>(
  config: MetaConfig,
  edge: string,
  fields: string,
  limit: number,
): Promise<T[]> {
  const url = new URL(`${META_GRAPH_BASE_URL}/${edge}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('limit', String(limit));
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      headers: { authorization: `Bearer ${config.accessToken}` },
      signal: AbortSignal.timeout(META_FETCH_TIMEOUT_MS),
    });
  } catch (cause) {
    // The cause may embed the request: only its class name is logged.
    console.error(
      `meta: ${edge} injoignable`,
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    throw new MetaUpstreamError(edge, 'unreachable', null);
  }
  if (!response.ok) {
    console.error(`meta: ${edge} refusé (${response.status})`);
    throw new MetaUpstreamError(edge, 'refused', response.status);
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Unreadable JSON: reported below like any body without `data`.
  }
  if (!hasDataArray(body)) {
    console.error(`meta: ${edge} réponse inattendue (${response.status})`);
    throw new MetaUpstreamError(edge, 'unexpected', response.status);
  }
  // Only objects can be items: anything else is dropped here rather than
  // failing the projection.
  return body.data.filter(isObject) as T[];
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasDataArray(body: unknown): body is { data: unknown[] } {
  return (
    typeof body === 'object' &&
    body !== null &&
    Array.isArray((body as { data?: unknown }).data)
  );
}

/** `GET /{page-id}/posts`: posts published by the Page itself. */
export function fetchFacebookPosts(
  config: MetaConfig,
  limit: number,
): Promise<FacebookPost[]> {
  return readEdge<FacebookPost>(
    config,
    `${config.facebookPageId}/posts`,
    FACEBOOK_POST_FIELDS,
    limit,
  );
}

/** `GET /{ig-user-id}/media`: media of the professional account. */
export function fetchInstagramMedia(
  config: MetaConfig,
  limit: number,
): Promise<InstagramMedia[]> {
  return readEdge<InstagramMedia>(
    config,
    `${config.instagramAccountId}/media`,
    INSTAGRAM_MEDIA_FIELDS,
    limit,
  );
}
