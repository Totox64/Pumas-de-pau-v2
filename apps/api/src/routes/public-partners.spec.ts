import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { AppEnv } from '../bindings';
import { documentsCacheKey } from '../public-documents/documents';
import {
  PARTNERSHIP_DOCUMENTS,
  REGISTRATION_DOCUMENTS,
} from '../public-documents/sources';
import { LOGO_CONTENT_SECURITY_POLICY } from '../partners/logos';
import { PartnerRepository } from '../partners/partners';
import { partnersCacheKey } from '../partners/public-partners';
import {
  FakeD1Database,
  FakeKVNamespace,
  FakeR2Bucket,
} from '../testing/fake-bindings';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ORIGIN = 'https://app.pumas.test';

describe('partenaires publics (liste et logos)', () => {
  let env: AppEnv['Bindings'];
  let db: FakeD1Database;
  let media: FakeR2Bucket;
  let partners: PartnerRepository;

  const get = (path: string) =>
    createApp().request(`${ORIGIN}/api/public/partners${path}`, {}, env);
  const seed = async (name: string, group: 'partners' | 'special') => {
    await media.put(`partners/${name}.png`, PNG);
    return partners.create({
      name,
      url: `https://example.org/${name}`,
      group,
      logoFileName: `${name}.png`,
    });
  };
  const codeOf = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;
  const breakDatabase = () => {
    env = {
      ...env,
      DB: {
        prepare: () => {
          throw new Error('D1 unavailable');
        },
      },
    } as unknown as AppEnv['Bindings'];
  };

  function stubCache() {
    const stored = new Map<string, { body: string; cacheControl: string }>();
    vi.stubGlobal('caches', {
      default: {
        match: async (key: string) =>
          stored.has(key) ? new Response(stored.get(key)?.body) : undefined,
        put: async (key: string, response: Response) => {
          stored.set(key, {
            body: await response.text(),
            cacheControl: response.headers.get('cache-control') ?? '',
          });
        },
      },
    });
    return stored;
  }

  beforeEach(() => {
    db = new FakeD1Database();
    media = new FakeR2Bucket();
    env = {
      DB: db,
      SESSIONS: new FakeKVNamespace(),
      CACHE: new FakeKVNamespace(),
      MEDIA: media,
      SESSION_SECRET: 'test-secret-please-change',
    } as unknown as AppEnv['Bindings'];
    partners = new PartnerRepository(db as unknown as D1Database);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('liste sans authentification, dans l’ordre d’affichage, sans id', async () => {
    await seed('Special', 'special');
    await seed('Alpha', 'partners');
    await seed('Beta', 'partners');
    const res = await get('');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    const body = (await res.json()) as { partners: Record<string, unknown>[] };
    expect(body.partners.map((p) => p['name'])).toEqual([
      'Alpha',
      'Beta',
      'Special',
    ]);
    expect(body.partners[0]).toEqual({
      name: 'Alpha',
      url: 'https://example.org/Alpha',
      group: 'partners',
      logoFileName: 'Alpha.png',
    });
    expect(body.partners.every((p) => !('id' in p))).toBe(true);
  });

  it('répond une liste vide quand la table est vide', async () => {
    const res = await get('');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ partners: [] });
  });

  it('garde un succès 300 s et sert l’entrée en cache', async () => {
    const stored = stubCache();
    await seed('Alpha', 'partners');
    await get('');
    expect(stored.get(partnersCacheKey(ORIGIN))?.cacheControl).toBe(
      'max-age=300',
    );
    await seed('Beta', 'partners');
    const second = (await (await get('')).json()) as {
      partners: unknown[];
    };
    expect(second.partners).toHaveLength(1);
  });

  it('garde un échec 60 s', async () => {
    const stored = stubCache();
    breakDatabase();
    const res = await get('');
    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe('PARTNERS_STORAGE_UNAVAILABLE');
    expect(stored.get(partnersCacheKey(ORIGIN))?.cacheControl).toBe(
      'max-age=60',
    );
  });

  it('ignore une entrée de cache invalide', async () => {
    const stored = stubCache();
    stored.set(partnersCacheKey(ORIGIN), {
      body: 'oops',
      cacheControl: 'max-age=300',
    });
    await seed('Alpha', 'partners');
    const res = await get('');
    expect(res.status).toBe(200);
    expect(
      ((await res.json()) as { partners: unknown[] }).partners,
    ).toHaveLength(1);
  });

  it('a une clé de cache distincte de celles des deux sources de documents', () => {
    const key = partnersCacheKey(ORIGIN);
    expect(key).toBe(`${ORIGIN}/__cache/partners/v1`);
    expect(key).not.toBe(documentsCacheKey(REGISTRATION_DOCUMENTS)(ORIGIN));
    expect(key).not.toBe(documentsCacheKey(PARTNERSHIP_DOCUMENTS)(ORIGIN));
  });

  it('répond 502 quand D1 est illisible', async () => {
    breakDatabase();
    const res = await get('');
    expect(res.status).toBe(502);
    expect(await codeOf(res)).toBe('PARTNERS_STORAGE_UNAVAILABLE');
  });

  describe('logos', () => {
    const SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

    it('sert un PNG avec ses en-têtes de sécurité', async () => {
      await media.put('partners/a.png', PNG);
      const res = await get('/logos/a.png');
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('content-security-policy')).toBe(
        LOGO_CONTENT_SECURITY_POLICY,
      );
      expect(res.headers.get('cache-control')).toBe('public, max-age=86400');
      expect(res.headers.get('content-disposition')).toBeNull();
      expect(res.headers.get('etag')).not.toBeNull();
    });

    it('sert un SVG avec la même politique de sécurité de contenu', async () => {
      await media.put('partners/a.svg', SVG);
      const res = await get('/logos/a.svg');
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/svg+xml');
      expect(res.headers.get('content-security-policy')).toBe(
        LOGO_CONTENT_SECURITY_POLICY,
      );
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    });

    it('sert jpeg et jpg en image/jpeg', async () => {
      await media.put('partners/a.jpeg', 'x');
      await media.put('partners/b.jpg', 'x');
      expect((await get('/logos/a.jpeg')).headers.get('content-type')).toBe(
        'image/jpeg',
      );
      expect((await get('/logos/b.jpg')).headers.get('content-type')).toBe(
        'image/jpeg',
      );
    });

    it('répond 404 pour un nom refusé ou absent, sans lire hors partners/', async () => {
      await media.put('registration/Charte.pdf', 'x');
      await media.put('partners/notes.txt', 'x');
      for (const name of [
        '..%2Fregistration%2FCharte.pdf',
        'a%2Fb.png',
        'notes.txt',
        'absent.png',
      ]) {
        const res = await get(`/logos/${name}`);
        expect(res.status).toBe(404);
        expect(await codeOf(res)).toBe('PARTNERS_NOT_FOUND');
      }
      expect(media.requestedKeys.every((k) => k.startsWith('partners/'))).toBe(
        true,
      );
    });

    it('ne sert pas un document de registration/ portant une extension d’image', async () => {
      await media.put('registration/photo.png', PNG);
      const res = await get('/logos/photo.png');
      expect(res.status).toBe(404);
    });

    it('répond 502 quand R2 est en panne', async () => {
      media.failing = true;
      const res = await get('/logos/a.png');
      expect(res.status).toBe(502);
      expect(await codeOf(res)).toBe('PARTNERS_STORAGE_UNAVAILABLE');
    });
  });
});
