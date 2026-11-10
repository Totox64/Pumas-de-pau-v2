import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import {
  loadSocialPosts,
  socialCacheKey,
  SOCIAL_CACHE_TTL_SECONDS,
  SOCIAL_FAILURE_TTL_SECONDS,
  SOCIAL_POSTS_PER_NETWORK,
} from './feed';
import type { EdgeCache } from '../http/edge-cache';

const FACEBOOK_POST = {
  id: 'f1',
  message: 'Facebook\n\ncorps',
  created_time: '2026-10-18T14:24:27+0000',
  permalink_url: 'https://www.facebook.com/p/1',
  full_picture: 'https://scontent.xx.fbcdn.net/f1.jpg',
};
const INSTAGRAM_MEDIA = {
  id: 'i1',
  caption: 'Instagram',
  media_type: 'IMAGE',
  media_url: 'https://scontent.cdninstagram.com/i1.jpg',
  permalink: 'https://www.instagram.com/p/i1/',
  timestamp: '2026-10-19T10:00:00+0000',
};

const ORIGIN = 'https://app.pumas.test';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Answers each Graph edge with its fixture. */
function metaFetch(url: string): Promise<Response> {
  if (url.includes('/posts?')) {
    return Promise.resolve(jsonResponse({ data: [FACEBOOK_POST] }));
  }
  if (url.includes('/media?')) {
    return Promise.resolve(jsonResponse({ data: [INSTAGRAM_MEDIA] }));
  }
  return Promise.resolve(jsonResponse({ error: {} }, 404));
}

/**
 * In-memory stand-in for the Workers Cache API (`caches.default`): honours
 * the `max-age` of the stored response, like the edge cache does.
 */
class FakeEdgeCache {
  private readonly entries = new Map<
    string,
    { body: string; expiresAt: number }
  >();

  async match(key: RequestInfo | URL): Promise<Response | undefined> {
    const entry = this.entries.get(String(key));
    if (!entry || entry.expiresAt <= Date.now()) return undefined;
    return new Response(entry.body);
  }

  async put(key: RequestInfo | URL, response: Response): Promise<void> {
    const maxAge = /max-age=(\d+)/.exec(
      response.headers.get('cache-control') ?? '',
    );
    if (!maxAge) throw new Error('réponse sans max-age : non cachable');
    this.entries.set(String(key), {
      body: await response.text(),
      expiresAt: Date.now() + Number(maxAge[1]) * 1000,
    });
  }

  keys(): string[] {
    return [...this.entries.keys()];
  }
}

describe('loadSocialPosts (passe-plat Meta avec cache de bord)', () => {
  let edge: FakeEdgeCache;
  let cache: EdgeCache;
  let env: Bindings;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-10-24T10:00:00Z') });
    edge = new FakeEdgeCache();
    cache = { store: edge, key: socialCacheKey(ORIGIN) };
    env = {
      META_PAGE_ACCESS_TOKEN: 'page-token',
      META_FACEBOOK_PAGE_ID: '628171470692791',
      META_INSTAGRAM_ACCOUNT_ID: '17841437173443177',
    } as unknown as Bindings;
    fetchMock = vi.fn(metaFetch);
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('répond « non configuré » sans appeler Meta quand le jeton manque', async () => {
    const result = await loadSocialPosts(
      { ...env, META_PAGE_ACCESS_TOKEN: undefined } as unknown as Bindings,
      cache,
    );

    expect(result).toEqual({ kind: 'not-configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('répond « non configuré » quand un identifiant de compte est vide', async () => {
    const result = await loadSocialPosts(
      { ...env, META_INSTAGRAM_ACCOUNT_ID: '' } as unknown as Bindings,
      cache,
    );

    expect(result).toEqual({ kind: 'not-configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lit les deux réseaux, 20 posts chacun, et fusionne du plus récent au plus ancien', async () => {
    const result = await loadSocialPosts(env, cache);

    expect(result.kind).toBe('ok');
    if (result.kind !== 'ok') return;
    expect(result.posts.map((p) => p.id)).toEqual(['i1', 'f1']);
    expect(result.posts[1]).toEqual({
      id: 'f1',
      publishedAt: '2026-10-18T14:24:27.000Z',
      title: 'Facebook',
      text: 'corps',
      images: ['https://scontent.xx.fbcdn.net/f1.jpg'],
      links: [
        { network: 'facebook', permalink: 'https://www.facebook.com/p/1' },
      ],
    });
    const urls = fetchMock.mock.calls.map(([u]) => new URL(u as string));
    expect(urls).toHaveLength(2);
    expect(SOCIAL_POSTS_PER_NETWORK).toBe(20);
    for (const url of urls) {
      expect(url.searchParams.get('limit')).toBe(
        String(SOCIAL_POSTS_PER_NETWORK),
      );
    }
  });

  it('versionne la clé de cache sous l’origine de la requête', () => {
    expect(socialCacheKey(ORIGIN)).toBe(
      'https://app.pumas.test/__cache/social/posts/v3',
    );
  });

  it('sert le cache pendant 5 minutes puis réinterroge Meta', async () => {
    await loadSocialPosts(env, cache);
    expect(edge.keys()).toEqual([cache.key]);
    expect(SOCIAL_CACHE_TTL_SECONDS).toBe(300);

    vi.advanceTimersByTime((SOCIAL_CACHE_TTL_SECONDS - 1) * 1000);
    const cached = await loadSocialPosts(env, cache);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cached.kind).toBe('ok');
    if (cached.kind === 'ok') {
      expect(cached.posts.map((p) => p.id)).toEqual(['i1', 'f1']);
    }

    vi.advanceTimersByTime(2 * 1000);
    await loadSocialPosts(env, cache);

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('traite une réponse Meta au format inattendu comme un échec gardé 60 s, sans 500', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes('/posts?')
        ? Promise.resolve(
            jsonResponse({ data: [{ ...FACEBOOK_POST, message: 42 }] }),
          )
        : metaFetch(url),
    );

    expect(await loadSocialPosts(env, cache)).toEqual({ kind: 'unavailable' });
    expect(console.error).toHaveBeenCalledWith(
      'social: projection impossible',
      'TypeError',
    );

    vi.advanceTimersByTime((SOCIAL_FAILURE_TTL_SECONDS - 1) * 1000);
    expect(await loadSocialPosts(env, cache)).toEqual({ kind: 'unavailable' });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(2 * 1000);
    await loadSocialPosts(env, cache);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('garde un échec Meta 60 s pour ne pas relancer Meta à chaque visiteur', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes('/media?')
        ? Promise.resolve(jsonResponse({ error: {} }, 500))
        : metaFetch(url),
    );

    expect(await loadSocialPosts(env, cache)).toEqual({ kind: 'unavailable' });
    expect(SOCIAL_FAILURE_TTL_SECONDS).toBe(60);

    vi.advanceTimersByTime((SOCIAL_FAILURE_TTL_SECONDS - 1) * 1000);
    expect(await loadSocialPosts(env, cache)).toEqual({ kind: 'unavailable' });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockImplementation(metaFetch);
    vi.advanceTimersByTime(2 * 1000);
    const recovered = await loadSocialPosts(env, cache);

    expect(recovered.kind).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('écarte un post Meta mal formé sans faire tomber le flux', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes('/posts?')
        ? Promise.resolve(
            jsonResponse({
              data: [FACEBOOK_POST, { id: 'f-bad', message: 'sans date' }],
            }),
          )
        : metaFetch(url),
    );

    const result = await loadSocialPosts(env, cache);

    expect(result.kind).toBe('ok');
    if (result.kind === 'ok') {
      expect(result.posts.map((p) => p.id)).toEqual(['i1', 'f1']);
    }
  });

  it('ignore une entrée de cache illisible et réinterroge Meta', async () => {
    await edge.put(
      cache.key,
      new Response('{not json', {
        headers: { 'cache-control': 'max-age=300' },
      }),
    );

    const result = await loadSocialPosts(env, cache);

    expect(result.kind).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sert quand même les posts si le cache est illisible ou non inscriptible', async () => {
    vi.spyOn(edge, 'match').mockRejectedValue(new Error('cache KO'));
    vi.spyOn(edge, 'put').mockRejectedValue(new Error('cache KO'));

    const result = await loadSocialPosts(env, cache);

    expect(result.kind).toBe('ok');
  });

  it('interroge Meta à chaque appel quand aucun cache n’est disponible', async () => {
    await loadSocialPosts(env, null);
    await loadSocialPosts(env, null);

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
