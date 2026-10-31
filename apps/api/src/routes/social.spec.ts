import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SOCIAL_ERROR_CODES } from '@pumas/shared-contracts';
import { createApp } from '../app';
import type { AppEnv } from '../bindings';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const FACEBOOK_POST = {
  id: 'f1',
  message: 'Facebook',
  created_time: '2026-10-18T14:24:27+0000',
  permalink_url: 'https://www.facebook.com/p/1',
};
const INSTAGRAM_MEDIA = {
  id: 'i1',
  caption: 'Instagram',
  media_type: 'IMAGE',
  media_url: 'https://scontent.cdninstagram.com/i1.jpg',
  permalink: 'https://www.instagram.com/p/i1/',
  timestamp: '2026-10-19T10:00:00+0000',
};

describe('GET /api/social/posts (relais public des réseaux sociaux)', () => {
  let env: AppEnv['Bindings'];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    env = {
      DB: new FakeD1Database(),
      SESSIONS: new FakeKVNamespace(),
      SESSION_SECRET: 'test-secret-please-change',
      META_PAGE_ACCESS_TOKEN: 'page-token',
      META_FACEBOOK_PAGE_ID: '628171470692791',
      META_INSTAGRAM_ACCOUNT_ID: '17841437173443177',
    } as unknown as AppEnv['Bindings'];
    fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.includes('/posts?')
          ? jsonResponse({ data: [FACEBOOK_POST] })
          : jsonResponse({ data: [INSTAGRAM_MEDIA] }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('répond 200 sans authentification avec le flux fusionné et un Cache-Control navigateur court', async () => {
    const res = await createApp().request('/api/social/posts', {}, env);

    expect(res.status).toBe(200);
    // Short browser window: the edge entry may already be almost 5 min old.
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    const body = (await res.json()) as { posts: { id: string }[] };
    expect(body.posts.map((p) => p.id)).toEqual(['i1', 'f1']);
  });

  it('met le flux en cache de bord sous l’origine de la requête quand le Cache API existe', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('caches', {
      default: {
        match: async (key: string) =>
          stored.has(key) ? new Response(stored.get(key)) : undefined,
        put: async (key: string, response: Response) => {
          stored.set(key, await response.text());
        },
      },
    });
    const app = createApp();

    await app.request('https://app.pumas.test/api/social/posts', {}, env);
    const second = await app.request(
      'https://app.pumas.test/api/social/posts',
      {},
      env,
    );

    expect([...stored.keys()]).toEqual([
      'https://app.pumas.test/__cache/social/posts/v3',
    ]);
    expect(second.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('répond 503 SOCIAL_NOT_CONFIGURED quand le jeton Meta est absent', async () => {
    const res = await createApp().request('/api/social/posts', {}, {
      ...env,
      META_PAGE_ACCESS_TOKEN: undefined,
    } as unknown as AppEnv['Bindings']);

    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      error: { code: SOCIAL_ERROR_CODES.NOT_CONFIGURED },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('répond 502 SOCIAL_UPSTREAM_UNAVAILABLE quand Meta refuse, sans relayer son message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { message: 'Invalid OAuth access token' } }, 401),
    );

    const res = await createApp().request('/api/social/posts', {}, env);

    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({
      error: { code: SOCIAL_ERROR_CODES.UPSTREAM_UNAVAILABLE },
    });
    expect(text).not.toContain('Invalid OAuth');
  });

  describe('paramètre limit', () => {
    beforeEach(() => {
      const posts = ['f1', 'f2', 'f3'].map((id, index) => ({
        ...FACEBOOK_POST,
        id,
        created_time: `2026-10-1${8 - index}T14:24:27+0000`,
      }));
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(
          url.includes('/posts?')
            ? jsonResponse({ data: posts })
            : jsonResponse({ data: [] }),
        ),
      );
    });

    it('limit=2 renvoie les deux plus récents sans changer la clé de cache', async () => {
      const stored = new Map<string, string>();
      vi.stubGlobal('caches', {
        default: {
          match: async (key: string) =>
            stored.has(key) ? new Response(stored.get(key)) : undefined,
          put: async (key: string, response: Response) => {
            stored.set(key, await response.text());
          },
        },
      });

      const res = await createApp().request(
        'https://app.pumas.test/api/social/posts?limit=2',
        {},
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as { posts: { id: string }[] };
      expect(body.posts.map((p) => p.id)).toEqual(['f1', 'f2']);
      expect([...stored.keys()]).toEqual([
        'https://app.pumas.test/__cache/social/posts/v3',
      ]);
    });

    it.each([
      ['1', ['f1']],
      ['40', ['f1', 'f2', 'f3']],
    ])('limit=%s est accepté', async (raw, expected) => {
      const res = await createApp().request(
        `/api/social/posts?limit=${raw}`,
        {},
        env,
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as { posts: { id: string }[] };
      expect(body.posts.map((p) => p.id)).toEqual(expected);
    });

    it.each(['', '0', '41', 'abc', '03', '3.5', '+3', ' 3'])(
      'limit=%s → 400 VALIDATION_ERROR',
      async (raw) => {
        const res = await createApp().request(
          `/api/social/posts?limit=${encodeURIComponent(raw)}`,
          {},
          env,
        );

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({
          error: { code: SOCIAL_ERROR_CODES.VALIDATION_ERROR },
        });
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it('sans limit, le flux complet est servi', async () => {
      const res = await createApp().request('/api/social/posts', {}, env);

      const body = (await res.json()) as { posts: { id: string }[] };
      expect(body.posts.map((p) => p.id)).toEqual(['f1', 'f2', 'f3']);
    });
  });
});
