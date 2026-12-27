import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PARTNER_LOGO_MAX_BYTES,
  PARTNERS_MAX,
  type PartnerDto,
  type Role,
} from '@pumas/shared-contracts';
import { createApp } from '../app';
import { hashPassword } from '../auth/password';
import { UserRepository } from '../auth/users';
import type { AppEnv } from '../bindings';
import { PartnerRepository } from '../partners/partners';
import {
  FakeD1Database,
  FakeKVNamespace,
  FakeR2Bucket,
} from '../testing/fake-bindings';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
const BASE = 'https://app.pumas.test/api/partners';

describe('administration des partenaires (bureau-admin)', () => {
  let env: AppEnv['Bindings'];
  let db: FakeD1Database;
  let media: FakeR2Bucket;
  let repo: UserRepository;
  let partners: PartnerRepository;
  let admin: (path: string, init?: RequestInit) => Promise<Response>;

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
      playedTeamIds: [],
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

  const png = (name = 'logo.png', bytes: Uint8Array = PNG) =>
    new File([bytes as BlobPart], name);
  const form = (fields: Record<string, string | File>): FormData => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
  };
  const valid = (): Record<string, string | File> => ({
    name: 'Mairie de Pau',
    url: 'https://www.pau.fr',
    group: 'partners',
    logo: png(),
  });
  const post = (fields: Record<string, string | File> = valid()) =>
    admin(BASE, { method: 'POST', body: form(fields) });
  const without = (key: string) => {
    const fields = valid();
    delete fields[key];
    return fields;
  };
  const put = (id: string, fields: Record<string, string | File>) =>
    admin(`${BASE}/${id}`, { method: 'PUT', body: form(fields) });
  const move = (id: string, body: unknown) =>
    admin(`${BASE}/${id}/move`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const remove = (id: string) => admin(`${BASE}/${id}`, { method: 'DELETE' });
  const codeOf = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;
  const logoKeys = () => media.keys().filter((k) => k.startsWith('partners/'));
  const seed = async (
    name: string,
    group: 'partners' | 'special' = 'partners',
  ) => {
    const logoFileName = `${name}.png`;
    await media.put(`partners/${logoFileName}`, PNG);
    return partners.create({
      name,
      url: `https://example.org/${name}`,
      group,
      logoFileName,
    });
  };
  const names = async () =>
    (
      (await (await admin(BASE)).json()) as { partners: PartnerDto[] }
    ).partners.map((p) => p.name);

  beforeEach(async () => {
    media = new FakeR2Bucket();
    db = new FakeD1Database();
    env = {
      DB: db,
      SESSIONS: new FakeKVNamespace(),
      CACHE: new FakeKVNamespace(),
      MEDIA: media,
      SESSION_SECRET: 'test-secret-please-change',
    } as unknown as AppEnv['Bindings'];
    repo = new UserRepository(env.DB);
    partners = new PartnerRepository(env.DB);
    admin = await loginAs('admin@example.com', ['bureau-admin']);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('autorisation', () => {
    const calls: [string, string, () => RequestInit][] = [
      ['GET', BASE, () => ({})],
      ['POST', BASE, () => ({ body: form(valid()) })],
      ['PUT', `${BASE}/p1`, () => ({ body: form(valid()) })],
      [
        'POST',
        `${BASE}/p1/move`,
        () => ({
          headers: { 'content-type': 'application/json' },
          body: '{"direction":"up"}',
        }),
      ],
      ['DELETE', `${BASE}/p1`, () => ({})],
    ];

    it.each(calls)(
      '%s %s répond 401 sans session',
      async (method, url, init) => {
        const res = await createApp().request(url, { method, ...init() }, env);
        expect(res.status).toBe(401);
      },
    );

    it.each(calls)(
      '%s %s répond 403 pour un coach',
      async (method, url, init) => {
        const coach = await loginAs('coach@example.com', ['coach']);
        const res = await coach(url, { method, ...init() });
        expect(res.status).toBe(403);
        expect(logoKeys()).toEqual([]);
      },
    );
  });

  describe('GET /partners', () => {
    it('liste dans l’ordre d’affichage, en no-store', async () => {
      await seed('s', 'special');
      await seed('a');
      const res = await admin(BASE);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await names()).toEqual(['a', 's']);
    });

    it('répond 502 quand D1 échoue', async () => {
      vi.spyOn(PartnerRepository.prototype, 'list').mockRejectedValue(
        new Error('D1 down'),
      );
      const res = await admin(BASE);
      expect(res.status).toBe(502);
      expect(await codeOf(res)).toBe('PARTNERS_STORAGE_UNAVAILABLE');
    });
  });

  describe('POST /partners', () => {
    it('crée le partenaire en fin de groupe et range le logo sous partners/', async () => {
      await seed('a');
      const res = await post();
      expect(res.status).toBe(201);
      const { partner } = (await res.json()) as { partner: PartnerDto };
      expect(partner).toMatchObject({
        name: 'Mairie de Pau',
        url: 'https://www.pau.fr',
        group: 'partners',
      });
      expect(media.keys()).toContain(`partners/${partner.logoFileName}`);
      expect(await names()).toEqual(['a', 'Mairie de Pau']);
    });

    const refusals: [string, () => Record<string, string | File>][] = [
      ['nom vide', () => ({ ...valid(), name: '  ' })],
      ['lien javascript:', () => ({ ...valid(), url: 'javascript:alert(1)' })],
      ['lien sans protocole', () => ({ ...valid(), url: 'www.pau.fr' })],
      ['groupe inconnu', () => ({ ...valid(), group: 'gold' })],
      ['logo absent', () => without('logo')],
      ['logo en texte', () => ({ ...valid(), logo: 'pas un fichier' })],
    ];
    it.each(refusals)('refuse : %s (400)', async (_, fields) => {
      const res = await post(fields());
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('PARTNERS_VALIDATION_ERROR');
      expect(logoKeys()).toEqual([]);
      expect(db.partners).toHaveLength(0);
    });

    it.each(['name', 'url', 'group', 'logo'])(
      'refuse un champ %s en double (400) sans rien écrire',
      async (key) => {
        const data = form(valid());
        data.append(key, key === 'logo' ? png('autre.png') : 'doublon');
        const res = await admin(BASE, { method: 'POST', body: data });
        expect(res.status).toBe(400);
        expect(await codeOf(res)).toBe('PARTNERS_VALIDATION_ERROR');
        expect(logoKeys()).toEqual([]);
        expect(db.partners).toHaveLength(0);
      },
    );

    it('refuse un type de logo non admis', async () => {
      const res = await post({ ...valid(), logo: png('logo.gif') });
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('PARTNERS_LOGO_TYPE_REJECTED');
      expect(logoKeys()).toEqual([]);
    });

    it('refuse un contenu qui ne correspond pas au type', async () => {
      const res = await post({ ...valid(), logo: png('logo.png', ZIP) });
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('PARTNERS_LOGO_CONTENT_REJECTED');
      expect(logoKeys()).toEqual([]);
    });

    it('refuse un logo trop lourd (413)', async () => {
      const big = new Uint8Array(PARTNER_LOGO_MAX_BYTES + 1);
      big.set(PNG);
      const res = await post({ ...valid(), logo: png('logo.png', big) });
      expect(res.status).toBe(413);
      expect(await codeOf(res)).toBe('PARTNERS_LOGO_TOO_LARGE');
      expect(logoKeys()).toEqual([]);
    });

    it('refuse au-delà de 50 partenaires (409)', async () => {
      for (let i = 0; i < PARTNERS_MAX; i++) await seed(`p${i}`);
      const before = media.keys();
      const res = await post();
      expect(res.status).toBe(409);
      expect(await codeOf(res)).toBe('PARTNERS_LIMIT_REACHED');
      expect(media.keys()).toEqual(before);
    });

    it('supprime le logo rangé quand la création échoue (502)', async () => {
      vi.spyOn(PartnerRepository.prototype, 'create').mockRejectedValue(
        new Error('D1 down'),
      );
      const res = await post();
      expect(res.status).toBe(502);
      expect(await codeOf(res)).toBe('PARTNERS_STORAGE_UNAVAILABLE');
      expect(logoKeys()).toEqual([]);
    });

    it('répond 502 quand R2 échoue', async () => {
      media.failingPut = true;
      const res = await post();
      expect(res.status).toBe(502);
      expect(await codeOf(res)).toBe('PARTNERS_STORAGE_UNAVAILABLE');
      expect(db.partners).toHaveLength(0);
    });

    it('garde le logo de la ligne créée même si une relecture échouerait', async () => {
      vi.spyOn(PartnerRepository.prototype, 'findById').mockRejectedValue(
        new Error('D1 down'),
      );
      const res = await post();
      expect(res.status).toBe(201);
      const { partner } = (await res.json()) as { partner: PartnerDto };
      expect(db.partners).toHaveLength(1);
      expect(db.partners[0].logo_file_name).toBe(partner.logoFileName);
      expect(logoKeys()).toEqual([`partners/${partner.logoFileName}`]);
    });
  });

  describe('PUT /partners/:id', () => {
    const fields = (extra: Record<string, string | File> = {}) => ({
      name: 'Nouveau nom',
      url: 'https://nouveau.example.org',
      group: 'partners',
      ...extra,
    });

    it('change les champs et garde le logo sans nouveau fichier', async () => {
      const a = await seed('a');
      const res = await put(a.id, fields());
      expect(res.status).toBe(200);
      const { partner } = (await res.json()) as { partner: PartnerDto };
      expect(partner).toMatchObject({
        id: a.id,
        name: 'Nouveau nom',
        url: 'https://nouveau.example.org',
        logoFileName: a.logoFileName,
      });
      expect(logoKeys()).toEqual(['partners/a.png']);
    });

    it('remplace le logo et supprime l’ancien objet', async () => {
      const a = await seed('a');
      const res = await put(a.id, fields({ logo: png('neuf.png') }));
      expect(res.status).toBe(200);
      const { partner } = (await res.json()) as { partner: PartnerDto };
      expect(partner.logoFileName).not.toBe('a.png');
      expect(logoKeys()).toEqual([`partners/${partner.logoFileName}`]);
    });

    it('passe en dernier du nouveau groupe', async () => {
      const a = await seed('a');
      await seed('s', 'special');
      await put(a.id, fields({ group: 'special' }));
      expect(await names()).toEqual(['s', 'Nouveau nom']);
    });

    it('refuse un logo invalide sans toucher au partenaire', async () => {
      const a = await seed('a');
      const res = await put(a.id, fields({ logo: png('x.png', ZIP) }));
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('PARTNERS_LOGO_CONTENT_REJECTED');
      expect(logoKeys()).toEqual(['partners/a.png']);
    });

    it('refuse un nom vide (400)', async () => {
      const a = await seed('a');
      const res = await put(a.id, fields({ name: '' }));
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe('PARTNERS_VALIDATION_ERROR');
    });

    it('refuse un logo trop lourd (413)', async () => {
      const a = await seed('a');
      const big = new Uint8Array(PARTNER_LOGO_MAX_BYTES + 1);
      big.set(PNG);
      const res = await put(a.id, fields({ logo: png('big.png', big) }));
      expect(res.status).toBe(413);
      expect(await codeOf(res)).toBe('PARTNERS_LOGO_TOO_LARGE');
    });

    it('répond 404 pour un id inconnu, sans objet orphelin', async () => {
      const res = await put('missing', fields({ logo: png() }));
      expect(res.status).toBe(404);
      expect(await codeOf(res)).toBe('PARTNERS_NOT_FOUND');
      expect(logoKeys()).toEqual([]);
    });

    it('répond 404 pour un id inconnu sans logo', async () => {
      expect((await put('missing', fields())).status).toBe(404);
    });

    it('garde le nouveau logo de la ligne modifiée même si une relecture échouerait', async () => {
      const a = await seed('a');
      vi.spyOn(PartnerRepository.prototype, 'findById').mockRejectedValue(
        new Error('D1 down'),
      );
      const res = await put(a.id, fields({ logo: png('neuf.png') }));
      expect(res.status).toBe(200);
      const { partner } = (await res.json()) as { partner: PartnerDto };
      expect(partner).toEqual({
        id: a.id,
        name: 'Nouveau nom',
        url: 'https://nouveau.example.org',
        group: 'partners',
        logoFileName: partner.logoFileName,
      });
      expect(db.partners[0].logo_file_name).toBe(partner.logoFileName);
      expect(logoKeys()).toEqual([`partners/${partner.logoFileName}`]);
    });

    it('supprime le nouveau logo quand la modification échoue (502)', async () => {
      const a = await seed('a');
      vi.spyOn(PartnerRepository.prototype, 'update').mockRejectedValue(
        new Error('D1 down'),
      );
      const res = await put(a.id, fields({ logo: png('neuf.png') }));
      expect(res.status).toBe(502);
      expect(logoKeys()).toEqual(['partners/a.png']);
    });
  });

  describe('POST /partners/:id/move', () => {
    it('down puis up rendent l’ordre initial', async () => {
      const a = await seed('a');
      await seed('b');
      await seed('c');
      const down = await move(a.id, { direction: 'down' });
      expect(down.status).toBe(200);
      const body = (await down.json()) as { partners: PartnerDto[] };
      expect(body.partners.map((p) => p.name)).toEqual(['b', 'a', 'c']);
      const up = await move(a.id, { direction: 'up' });
      expect(
        ((await up.json()) as { partners: PartnerDto[] }).partners.map(
          (p) => p.name,
        ),
      ).toEqual(['a', 'b', 'c']);
    });

    it('sans effet aux bornes (200)', async () => {
      const a = await seed('a');
      const b = await seed('b');
      expect((await move(a.id, { direction: 'up' })).status).toBe(200);
      expect((await move(b.id, { direction: 'down' })).status).toBe(200);
      expect(await names()).toEqual(['a', 'b']);
    });

    it.each([{ direction: 'left' }, {}, 'up'])(
      'refuse %j (400)',
      async (body) => {
        const a = await seed('a');
        const res = await move(a.id, body);
        expect(res.status).toBe(400);
        expect(await codeOf(res)).toBe('PARTNERS_VALIDATION_ERROR');
      },
    );

    it('répond 404 pour un id inconnu', async () => {
      const res = await move('missing', { direction: 'up' });
      expect(res.status).toBe(404);
      expect(await codeOf(res)).toBe('PARTNERS_NOT_FOUND');
    });

    it('répond 404 pour un partenaire supprimé entre la lecture de sa ligne et celle de son groupe', async () => {
      const a = await seed('a');
      await seed('b');
      const prepare = db.prepare.bind(db);
      let deleted = false;
      vi.spyOn(db, 'prepare').mockImplementation((sql: string) => {
        if (
          !deleted &&
          sql.startsWith('SELECT * FROM partners WHERE group_key')
        ) {
          const index = db.partners.findIndex((r) => r.id === a.id);
          expect(index).toBeGreaterThanOrEqual(0);
          db.partners.splice(index, 1);
          deleted = true;
        }
        return prepare(sql);
      });
      const res = await move(a.id, { direction: 'down' });
      expect(deleted).toBe(true);
      expect(res.status).toBe(404);
      expect(await codeOf(res)).toBe('PARTNERS_NOT_FOUND');
    });

    it('refuse un corps de plus de 4 Ko (413)', async () => {
      const a = await seed('a');
      const res = await move(a.id, {
        direction: 'up',
        padding: 'x'.repeat(5_000),
      });
      expect(res.status).toBe(413);
      expect(await codeOf(res)).toBe('PARTNERS_VALIDATION_ERROR');
    });
  });

  describe('DELETE /partners/:id', () => {
    it('supprime la ligne et l’objet du logo, puis 404', async () => {
      const a = await seed('a');
      const res = await remove(a.id);
      expect(res.status).toBe(204);
      expect(db.partners).toHaveLength(0);
      expect(logoKeys()).toEqual([]);
      expect((await remove(a.id)).status).toBe(404);
    });

    it('réussit même si la suppression du logo échoue', async () => {
      const a = await seed('a');
      media.failingDelete = true;
      expect((await remove(a.id)).status).toBe(204);
      expect(db.partners).toHaveLength(0);
    });

    it('répond 502 quand D1 échoue', async () => {
      const a = await seed('a');
      vi.spyOn(PartnerRepository.prototype, 'delete').mockRejectedValue(
        new Error('D1 down'),
      );
      const res = await remove(a.id);
      expect(res.status).toBe(502);
      expect(await codeOf(res)).toBe('PARTNERS_STORAGE_UNAVAILABLE');
    });
  });
});
