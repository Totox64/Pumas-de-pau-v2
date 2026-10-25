import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchFacebookPosts,
  fetchInstagramMedia,
  META_FETCH_TIMEOUT_MS,
  META_GRAPH_BASE_URL,
  MetaUpstreamError,
  type MetaConfig,
} from './meta-graph';

const TOKEN = 'test-page-token';
const config: MetaConfig = {
  accessToken: TOKEN,
  facebookPageId: '628171470692791',
  instagramAccountId: '17841437173443177',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('client Graph API Meta', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: [] }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function firstRequest(): { url: URL; init: RequestInit } {
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    return { url: new URL(url), init };
  }

  it('lit les posts de la Page avec les champs attendus, le jeton en en-tête et un délai borné', async () => {
    const post = {
      id: 'p1',
      message: 'Coupe',
      created_time: '2026-10-18T14:24:27+0000',
      permalink_url: 'https://www.facebook.com/p/1',
    };
    fetchMock.mockResolvedValue(jsonResponse({ data: [post] }));

    const posts = await fetchFacebookPosts(config, 20);

    expect(posts).toEqual([post]);
    const { url, init } = firstRequest();
    expect(`${url.origin}${url.pathname}`).toBe(
      `${META_GRAPH_BASE_URL}/628171470692791/posts`,
    );
    expect(url.searchParams.get('fields')).toBe(
      'id,message,story,created_time,permalink_url,full_picture,attachments{media_type,media{image},subattachments.limit(10){media_type,media{image}}}',
    );
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.has('access_token')).toBe(false);
    expect(new Headers(init.headers).get('authorization')).toBe(
      `Bearer ${TOKEN}`,
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(META_FETCH_TIMEOUT_MS).toBe(10_000);
  });

  it('lit les médias Instagram avec les champs attendus', async () => {
    await fetchInstagramMedia(config, 20);

    const { url } = firstRequest();
    expect(`${url.origin}${url.pathname}`).toBe(
      `${META_GRAPH_BASE_URL}/17841437173443177/media`,
    );
    expect(url.searchParams.get('fields')).toBe(
      'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children.limit(10){media_type,media_url,thumbnail_url}',
    );
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.has('access_token')).toBe(false);
  });

  it('signale un refus de Meta par une erreur amont portant le statut, sans relayer le corps', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { error: { message: `Invalid token ${TOKEN}`, code: 190 } },
        400,
      ),
    );

    const failure = await fetchFacebookPosts(config, 20).catch((e) => e);

    expect(failure).toBeInstanceOf(MetaUpstreamError);
    expect((failure as MetaUpstreamError).status).toBe(400);
    expect(String(failure)).not.toContain(TOKEN);
    expect(String(failure)).not.toContain('Invalid token');
  });

  it('signale et journalise une réponse sans tableau data comme inattendue, pas comme un refus', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ unexpected: true }));

    const failure = await fetchInstagramMedia(config, 20).catch((e) => e);

    expect(failure).toBeInstanceOf(MetaUpstreamError);
    expect(String(failure)).toContain('réponse inattendue');
    expect(String(failure)).not.toContain('refusé');
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('réponse inattendue'),
    );
  });

  it('signale un corps JSON illisible comme une réponse inattendue', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));

    const failure = await fetchFacebookPosts(config, 20).catch((e) => e);

    expect(failure).toBeInstanceOf(MetaUpstreamError);
    expect(String(failure)).toContain('réponse inattendue');
  });

  it('ignore les entrées de data qui ne sont pas des objets', async () => {
    const post = {
      id: 'p1',
      created_time: '2026-10-18T14:24:27+0000',
      permalink_url: 'https://www.facebook.com/p/1',
    };
    fetchMock.mockResolvedValue(
      jsonResponse({ data: [null, 'texte', 42, post, ['tableau']] }),
    );

    await expect(fetchFacebookPosts(config, 20)).resolves.toEqual([post]);
  });

  it('signale une panne réseau comme une erreur amont sans statut ni jeton', async () => {
    fetchMock.mockRejectedValue(new TypeError(`fetch failed for ${TOKEN}`));

    const failure = await fetchFacebookPosts(config, 20).catch((e) => e);

    expect(failure).toBeInstanceOf(MetaUpstreamError);
    expect((failure as MetaUpstreamError).status).toBeNull();
    expect(String(failure)).not.toContain(TOKEN);
  });
});
