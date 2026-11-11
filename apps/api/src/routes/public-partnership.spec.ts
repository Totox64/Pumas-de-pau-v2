import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { AppEnv } from '../bindings';
import { PARTNERSHIP_DOCUMENTS } from '../public-documents/sources';
import {
  FakeD1Database,
  FakeKVNamespace,
  FakeR2Bucket,
} from '../testing/fake-bindings';

type Listed = {
  fileName: string;
  label: string;
  extension: string;
  sizeBytes: number;
};

describe('documents du dossier de partenariat (R2)', () => {
  let env: AppEnv['Bindings'];
  let media: FakeR2Bucket;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  const request = (path: string, url = 'https://app.pumas.test') =>
    createApp().request(`${url}/api/public/${path}`, {}, env);
  const get = (path: string, url?: string) =>
    request(`partnership/${path}`, url);
  const documents = (res: Response) =>
    res.json() as Promise<{ documents: Listed[] }>;

  beforeEach(() => {
    media = new FakeR2Bucket();
    env = {
      DB: new FakeD1Database(),
      SESSIONS: new FakeKVNamespace(),
      CACHE: new FakeKVNamespace(),
      MEDIA: media,
      SESSION_SECRET: 'test-secret-please-change',
    } as unknown as AppEnv['Bindings'];
    media.put('partnership/Dossier de partenariat.pdf', 'abcd');
    media.put('partnership/notes.txt', 'n');
    media.put('partnership/archive/vieux.pdf', 'v');
    media.put('registration/Charte du club.pdf', 'abc');
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('liste les documents admis du préfixe partnership', async () => {
    const res = await get('documents');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await res.json()).toEqual({
      documents: [
        {
          fileName: 'Dossier de partenariat.pdf',
          label: 'Dossier de partenariat',
          extension: 'pdf',
          sizeBytes: 4,
        },
      ],
    });
  });

  it('répond 200 avec une liste vide quand le préfixe est vide', async () => {
    env = {
      ...env,
      MEDIA: new FakeR2Bucket(),
    } as unknown as AppEnv['Bindings'];
    const res = await get('documents');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ documents: [] });
  });

  it('admet une extension en majuscules et la sert en PDF', async () => {
    media.put('partnership/Plaquette.PDF', 'x');
    const body = await documents(await get('documents'));
    expect(body.documents).toContainEqual({
      fileName: 'Plaquette.PDF',
      label: 'Plaquette',
      extension: 'pdf',
      sizeBytes: 1,
    });
    const res = await get('documents/Plaquette.PDF');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
  });

  it('trie les documents par libellé', async () => {
    media.put('partnership/Ancien dossier.pdf', 'y');
    const body = await documents(await get('documents'));
    expect(body.documents.map((d) => d.label)).toEqual([
      'Ancien dossier',
      'Dossier de partenariat',
    ]);
  });

  it('télécharge un document avec ses en-têtes', async () => {
    const res = await get('documents/Dossier%20de%20partenariat.pdf');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('abcd');
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="Dossier de partenariat.pdf"; filename*=UTF-8''Dossier%20de%20partenariat.pdf`,
    );
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('etag')).toBeTruthy();
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
  });

  it.each([
    '..%2Fsecret.pdf',
    'a%2Fb.pdf',
    'a%5Cb.pdf',
    'notes.txt',
    '.pdf',
    'absent.pdf',
  ])('répond 404 pour le nom hostile ou absent %s', async (name) => {
    const res = await get(`documents/${name}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: {
        code: 'PARTNERSHIP_DOCUMENT_NOT_FOUND',
        message: 'Document introuvable.',
      },
    });
    expect(
      media.requestedKeys.every(
        (k) =>
          k.startsWith(PARTNERSHIP_DOCUMENTS.prefix) &&
          !/[\\/]/.test(k.slice(PARTNERSHIP_DOCUMENTS.prefix.length)),
      ),
    ).toBe(true);
    if (name !== 'absent.pdf') expect(media.requestedKeys).toEqual([]);
  });

  it('isole le préfixe partnership du préfixe registration', async () => {
    expect((await get('documents/Charte%20du%20club.pdf')).status).toBe(404);
    const res = await request(
      'registration/documents/Dossier%20de%20partenariat.pdf',
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'REGISTRATION_DOCUMENT_NOT_FOUND',
    );
  });

  it('répond 502 quand R2 échoue à la liste', async () => {
    media.failing = true;
    const res = await get('documents');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: {
        code: 'PARTNERSHIP_STORAGE_UNAVAILABLE',
        message: 'Les documents sont indisponibles, réessayez plus tard.',
      },
    });
    expect(errorSpy).toHaveBeenCalled();
  });

  it('répond 502 quand R2 échoue au téléchargement', async () => {
    media.failing = true;
    const res = await get('documents/Dossier%20de%20partenariat.pdf');
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'PARTNERSHIP_STORAGE_UNAVAILABLE',
    );
    expect(errorSpy).toHaveBeenCalled();
  });

  it('met la liste en cache de bord sans mélanger les deux préfixes', async () => {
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
    const listSpy = vi.spyOn(media, 'list');

    await request('registration/documents');
    const first = await get('documents');
    const text = await first.text();
    expect([...stored.keys()]).toEqual([
      'https://app.pumas.test/__cache/registration/documents/v1',
      'https://app.pumas.test/__cache/partnership/documents/v1',
    ]);
    expect(text).toContain('Dossier de partenariat');
    expect(text).not.toContain('Charte du club');

    listSpy.mockClear();
    const second = await get('documents');
    expect(second.status).toBe(200);
    expect(listSpy).not.toHaveBeenCalled();
  });
});
