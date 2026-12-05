import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword } from '../auth/password';
import { UserRepository } from '../auth/users';
import type { AppEnv } from '../bindings';
import {
  FakeD1Database,
  FakeKVNamespace,
  FakeR2Bucket,
} from '../testing/fake-bindings';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const BASE = 'https://app.pumas.test/api/partnership/documents';

describe('administration du dossier de partenariat (bureau-admin)', () => {
  let env: AppEnv['Bindings'];
  let media: FakeR2Bucket;
  let cookie: string;

  const call = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    return createApp().request(path, { ...init, headers }, env);
  };
  const file = (name = 'x.pdf') => new File([PDF as BlobPart], name);
  const form = (fields: Record<string, string | File>): FormData => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
  };
  const post = (label: string) =>
    call(BASE, { method: 'POST', body: form({ label, file: file() }) });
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
    const repo = new UserRepository(env.DB);
    const created = await repo.create({
      email: 'admin@example.com',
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
      roles: ['bureau-admin'],
    });
    cookie = '';
    const login = await call('https://app.pumas.test/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@example.com',
        password: 'password123',
      }),
    });
    cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  });

  it('répond 401 sans session', async () => {
    const saved = cookie;
    cookie = '';
    expect((await call(BASE)).status).toBe(401);
    cookie = saved;
  });

  it('un fichier non admis ne compte pas : POST (201) puis 409 au second', async () => {
    await media.put('partnership/notes.txt', 'n');
    const first = await post('Dossier de partenariat');
    expect(first.status).toBe(201);
    const second = await post('Autre');
    expect(second.status).toBe(409);
    expect(await codeOf(second)).toBe('PARTNERSHIP_DOCUMENT_LIMIT_REACHED');
  });

  const sized = (size: number): File => {
    const bytes = new Uint8Array(size);
    bytes.set(PDF);
    return new File([bytes as BlobPart], 'dossier.pdf');
  };

  it('accepte un dossier de 50 Mo tout juste (201)', async () => {
    const res = await call(BASE, {
      method: 'POST',
      body: form({ label: 'Dossier', file: sized(50_000_000) }),
    });
    expect(res.status).toBe(201);
  }, 30_000);

  it('refuse un dossier de plus de 50 Mo (413) sans rien écrire', async () => {
    const res = await call(BASE, {
      method: 'POST',
      body: form({ label: 'Dossier', file: sized(50_000_001) }),
    });
    expect(res.status).toBe(413);
    expect(await codeOf(res)).toBe('PARTNERSHIP_DOCUMENT_TOO_LARGE');
    expect(media.keys().filter((k) => k.startsWith('partnership/'))).toEqual(
      [],
    );
  }, 30_000);

  it('remplace le dossier déjà en place (200)', async () => {
    await post('Dossier');
    const res = await call(`${BASE}/${encodeURIComponent('Dossier.pdf')}`, {
      method: 'PUT',
      body: form({ file: file('nouveau.pdf') }),
    });
    expect(res.status).toBe(200);
  });

  it('ne touche ni registration/ ni partners/', async () => {
    await media.put('registration/Charte.pdf', PDF);
    await media.put('partners/logo.png', 'p');
    await post('Dossier');
    await call(`${BASE}/${encodeURIComponent('Dossier.pdf')}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: '{"label":"Renommé"}',
    });
    await call(`${BASE}/${encodeURIComponent('Renommé.pdf')}`, {
      method: 'DELETE',
    });
    expect(media.keys()).toEqual([
      'partners/logo.png',
      'registration/Charte.pdf',
    ]);
  });

  it('ne liste ni ne supprime un fichier de registration/', async () => {
    await media.put('registration/Charte.pdf', PDF);
    const list = (await (await call(BASE)).json()) as { documents: unknown[] };
    expect(list.documents).toEqual([]);
    const res = await call(`${BASE}/${encodeURIComponent('Charte.pdf')}`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(404);
    expect(await codeOf(res)).toBe('PARTNERSHIP_DOCUMENT_NOT_FOUND');
    expect(media.keys()).toEqual(['registration/Charte.pdf']);
  });
});
