import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PUBLIC_DOCUMENT_MAX_BYTES, type Role } from '@pumas/shared-contracts';
import { createApp } from '../app';
import { hashPassword } from '../auth/password';
import { UserRepository } from '../auth/users';
import type { AppEnv } from '../bindings';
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

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const BASE = 'https://app.pumas.test/api/registration/documents';

describe('administration des documents d’inscription (bureau-admin)', () => {
  let env: AppEnv['Bindings'];
  let media: FakeR2Bucket;
  let repo: UserRepository;
  let admin: (path: string, init?: RequestInit) => Promise<Response>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  function client() {
    let cookie = '';
    return async (path: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      const res = await createApp().request(path, { ...init, headers }, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return res;
    };
  }

  async function loginAs(email: string, roles: Role[]) {
    const created = await repo.create({
      email,
      password: await hashPassword('password123'),
      firstName: 'T',
      lastName: 'Test',
      birthDate: '1990-01-01',
    });
    await repo.updateAccount(created.id, {
      firstName: 'T',
      lastName: 'Test',
      birthDate: '1990-01-01',
      licenceNumber: null,
      teamIds: [],
      roles,
    });
    const cli = client();
    await cli('https://app.pumas.test/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'password123' }),
    });
    return cli;
  }

  const form = (fields: Record<string, string | File>): FormData => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
  };
  const pdf = (name = 'x.pdf', bytes: Uint8Array = PDF) =>
    new File([bytes as BlobPart], name);
  const post = (label: string | null, file: string | File = pdf()) =>
    admin(BASE, {
      method: 'POST',
      body: form(label === null ? { file } : { label, file }),
    });
  const put = (fileName: string, file: string | File = pdf()) =>
    admin(`${BASE}/${encodeURIComponent(fileName)}`, {
      method: 'PUT',
      body: form({ file }),
    });
  const patch = (fileName: string, body: BodyInit) =>
    admin(`${BASE}/${encodeURIComponent(fileName)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body,
    });
  const remove = (fileName: string) =>
    admin(`${BASE}/${encodeURIComponent(fileName)}`, { method: 'DELETE' });
  const codeOf = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;

  beforeEach(async () => {
    media = new FakeR2Bucket();
    env = {
      DB: new FakeD1Database(),
      SESSIONS: new FakeKVNamespace(),
      CACHE: new FakeKVNamespace(),
      MEDIA: media,
      SESSION_SECRET: 'test-secret-please-change',
    } as unknown as AppEnv['Bindings'];
    repo = new UserRepository(env.DB);
    admin = await loginAs('admin@example.com', ['bureau-admin']);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('autorisation', () => {
    const calls: [string, string, () => RequestInit][] = [
      ['GET', BASE, () => ({})],
      ['POST', BASE, () => ({ body: form({ label: 'A', file: pdf() }) })],
      [
        'PATCH',
        `${BASE}/a.pdf`,
        () => ({
          headers: { 'content-type': 'application/json' },
          body: '{"label":"B"}',
        }),
      ],
      ['PUT', `${BASE}/a.pdf`, () => ({ body: form({ file: pdf() }) })],
      ['DELETE', `${BASE}/a.pdf`, () => ({})],
    ];

    it.each(calls)('%s répond 401 sans session', async (method, url, init) => {
      const res = await client()(url, { method, ...init() });
      expect(res.status).toBe(401);
    });

    it.each(calls)('%s répond 403 pour un coach', async (method, url, init) => {
      const coach = await loginAs('coach@example.com', ['coach']);
      const res = await coach(url, { method, ...init() });
      expect(res.status).toBe(403);
    });

    it('répond 401, pas 413, à un POST anonyme de 11 Mo', async () => {
      const big = pdf('big.pdf', new Uint8Array(11_000_000));
      const res = await client()(BASE, {
        method: 'POST',
        body: form({ label: 'Gros', file: big }),
      });
      expect(res.status).toBe(401);
    });
  });

  describe('GET', () => {
    it('liste triée, sans cache, lue dans R2 à chaque appel', async () => {
      await media.put('registration/B.pdf', PDF);
      await media.put('registration/A.pdf', PDF);
      const first = await admin(BASE);
      expect(first.status).toBe(200);
      expect(first.headers.get('cache-control')).toBe('no-store');
      const names = ((await first.json()) as { documents: Listed[] }).documents;
      expect(names.map((d) => d.label)).toEqual(['A', 'B']);

      await media.put('registration/C.pdf', PDF);
      const second = (await (await admin(BASE)).json()) as {
        documents: Listed[];
      };
      expect(second.documents.map((d) => d.label)).toEqual(['A', 'B', 'C']);
    });

    it('répond 502 quand R2 est en panne', async () => {
      media.failing = true;
      const res = await admin(BASE);
      expect(res.status).toBe(502);
      expect(await codeOf(res)).toBe('REGISTRATION_STORAGE_UNAVAILABLE');
      expect(errorSpy).toHaveBeenCalled();
    });
  });

  describe('POST', () => {
    it('crée le document (201) et le range sous registration/', async () => {
      const res = await post('Charte du club');
      expect(res.status).toBe(201);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toEqual({
        document: {
          fileName: 'Charte du club.pdf',
          label: 'Charte du club',
          extension: 'pdf',
          sizeBytes: PDF.length,
        },
      });
      expect(media.keys()).toEqual(['registration/Charte du club.pdf']);
    });

    it('normalise une extension en capitales', async () => {
      const res = await post('Bulletin', pdf('Bulletin.PDF'));
      const { document } = (await res.json()) as { document: Listed };
      expect(document.fileName).toBe('Bulletin.pdf');
      expect(document.extension).toBe('pdf');
    });

    it('refuse un label absent (400)', async () => {
      const res = await post(null);
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_NAME_INVALID');
    });

    it('refuse un champ file textuel (400)', async () => {
      const res = await post('A', 'pas un fichier');
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_CONTENT_REJECTED');
    });

    it('refuse un type non admis (400)', async () => {
      const res = await post('A', pdf('x.txt'));
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_TYPE_REJECTED');
    });

    it('refuse un nom déjà pris (409)', async () => {
      await post('A');
      const res = await post('A');
      expect(res.status).toBe(409);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_NAME_TAKEN');
    });

    it('refuse un 21e document (409)', async () => {
      for (let i = 0; i < 20; i++) {
        await media.put(`registration/Doc ${i}.pdf`, PDF);
      }
      const res = await post('Un de trop');
      expect(res.status).toBe(409);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_LIMIT_REACHED');
    });

    it('refuse un fichier trop lourd (413) sans rien écrire', async () => {
      const big = new Uint8Array(PUBLIC_DOCUMENT_MAX_BYTES + 1);
      big.set(PDF);
      const res = await post('Gros', pdf('gros.pdf', big));
      expect(res.status).toBe(413);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_TOO_LARGE');
      expect(media.keys()).toEqual([]);
    });

    it('accepte un fichier de 50 Mo tout juste (201)', async () => {
      const exact = new Uint8Array(50_000_000);
      exact.set(PDF);
      const res = await post('Gros', pdf('gros.pdf', exact));
      expect(res.status).toBe(201);
      expect(
        ((await res.json()) as { document: Listed }).document.sizeBytes,
      ).toBe(50_000_000);
    }, 30_000);

    it('ne garde pas le corps brut de la requête en mémoire (multipart lu une fois)', async () => {
      const raw = vi.spyOn(Request.prototype, 'arrayBuffer');
      const res = await post('Brut');
      expect(res.status).toBe(201);
      expect(raw).not.toHaveBeenCalled();
      raw.mockRestore();
    });

    it('refuse un corps qui n’est pas un formulaire multipart (400) sans rien écrire', async () => {
      const res = await admin(BASE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ label: 'A', file: 'x' }),
      });
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_CONTENT_REJECTED');
      expect(media.keys()).toEqual([]);
    });

    it('refuse deux fichiers (400) ou deux noms (400) sans rien écrire', async () => {
      const twoFiles = new FormData();
      twoFiles.append('label', 'A');
      twoFiles.append('file', pdf('a.pdf'));
      twoFiles.append('file', pdf('b.pdf'));
      const files = await admin(BASE, { method: 'POST', body: twoFiles });
      expect(files.status).toBe(400);
      expect(await codeOf(files)).toBe(
        'REGISTRATION_DOCUMENT_CONTENT_REJECTED',
      );
      const twoLabels = new FormData();
      twoLabels.append('label', 'A');
      twoLabels.append('label', 'B');
      twoLabels.append('file', pdf());
      const labels = await admin(BASE, { method: 'POST', body: twoLabels });
      expect(labels.status).toBe(400);
      expect(await codeOf(labels)).toBe('REGISTRATION_DOCUMENT_NAME_INVALID');
      expect(media.keys()).toEqual([]);
    });

    it('répond 502 quand R2 refuse l’écriture', async () => {
      media.failingPut = true;
      const res = await post('A');
      expect(res.status).toBe(502);
      expect(await codeOf(res)).toBe('REGISTRATION_STORAGE_UNAVAILABLE');
    });
  });

  describe('PATCH', () => {
    it('renomme (200) et supprime l’ancienne clé', async () => {
      await post('Ancien');
      const res = await patch('Ancien.pdf', '{"label":"Nouveau"}');
      expect(res.status).toBe(200);
      expect(media.keys()).toEqual(['registration/Nouveau.pdf']);
    });

    it('refuse un corps non JSON (400)', async () => {
      await post('A');
      const res = await patch('A.pdf', 'pas du json');
      expect(res.status).toBe(400);
    });

    it('répond 404 pour un document absent', async () => {
      const res = await patch('Absent.pdf', '{"label":"B"}');
      expect(res.status).toBe(404);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_NOT_FOUND');
    });

    it('répond 404 pour un nom qui sort du dossier', async () => {
      const res = await patch('../x.pdf', '{"label":"B"}');
      expect(res.status).toBe(404);
    });

    it('refuse un corps de plus de 4 Ko (413) sans rien renommer', async () => {
      await post('A');
      const res = await patch(
        'A.pdf',
        JSON.stringify({ label: 'B', padding: 'x'.repeat(5_000) }),
      );
      expect(res.status).toBe(413);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_NAME_INVALID');
      expect(media.keys()).toEqual(['registration/A.pdf']);
    });
  });

  describe('PUT', () => {
    it('ne garde pas le corps brut de la requête en mémoire (multipart lu une fois)', async () => {
      await post('Charte');
      const raw = vi.spyOn(Request.prototype, 'arrayBuffer');
      const res = await put('Charte.pdf');
      expect(res.status).toBe(200);
      expect(raw).not.toHaveBeenCalled();
      raw.mockRestore();
    });

    it('remplace le fichier en changeant d’extension (200)', async () => {
      await post('Charte');
      const zip = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'c.zip');
      const res = await put('Charte.pdf', zip);
      expect(res.status).toBe(200);
      expect(media.keys()).toEqual(['registration/Charte.zip']);
    });

    it('refuse un changement d’extension vers un autre document listé (409)', async () => {
      await post('Bulletin');
      media.put(
        'registration/Bulletin.zip',
        new Uint8Array([0x50, 0x4b, 3, 4]),
      );
      const zip = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'b.zip');
      const res = await put('Bulletin.pdf', zip);
      expect(res.status).toBe(409);
      expect(await codeOf(res)).toBe('REGISTRATION_DOCUMENT_NAME_TAKEN');
      expect(media.keys()).toEqual([
        'registration/Bulletin.pdf',
        'registration/Bulletin.zip',
      ]);
    });
  });

  describe('DELETE', () => {
    it('répond 204 puis 404 au second appel', async () => {
      await post('A');
      expect((await remove('A.pdf')).status).toBe(204);
      const again = await remove('A.pdf');
      expect(again.status).toBe(404);
      expect(await codeOf(again)).toBe('REGISTRATION_DOCUMENT_NOT_FOUND');
    });
  });

  it('gère un nom à encoder de bout en bout', async () => {
    const label = 'Fiche n°1 100% #2';
    const name = `${label}.pdf`;
    expect((await post(label)).status).toBe(201);
    const download = await createApp().request(
      `https://app.pumas.test/api/public/registration/documents/${encodeURIComponent(name)}`,
      {},
      env,
    );
    expect(download.status).toBe(200);
    expect((await patch(name, '{"label":"Fiche n°1 100% #3"}')).status).toBe(
      200,
    );
    expect((await put('Fiche n°1 100% #3.pdf')).status).toBe(200);
    expect((await remove('Fiche n°1 100% #3.pdf')).status).toBe(204);
    expect(media.keys()).toEqual([]);
  });

  it('reflète les écritures dans la liste publique', async () => {
    await post('B');
    await post('A');
    await remove('B.pdf');
    const res = await createApp().request(
      'https://app.pumas.test/api/public/registration/documents',
      {},
      env,
    );
    const { documents } = (await res.json()) as { documents: Listed[] };
    expect(documents.map((d) => d.fileName)).toEqual(['A.pdf']);
  });
});
