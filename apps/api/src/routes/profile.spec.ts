import type { ProfileResponse } from '@pumas/shared-contracts';
import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';

function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const kv = new FakeKVNamespace();
  const env = {
    DB: db,
    SESSIONS: kv,
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
  function client() {
    let cookie = '';
    return async function request(
      path: string,
      init: RequestInit = {},
    ): Promise<Response> {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      const res = await app.request(path, { ...init, headers }, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return res;
    };
  }
  return { db, kv, client, repo: new UserRepository(env.DB) };
}

async function seed(
  h: ReturnType<typeof harness>,
  birthDate = '1987-07-02',
): Promise<string> {
  const u = await h.repo.create({
    email: 'sophie@x.fr',
    password: await hashPassword('password123'),
    firstName: 'Sophie',
    lastName: 'Bidegain',
    birthDate,
  });
  return u.id;
}

async function login(h: ReturnType<typeof harness>) {
  const cli = h.client();
  await cli('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'sophie@x.fr', password: 'password123' }),
  });
  return cli;
}

function yearsAgo(n: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - n);
  return d.toISOString().slice(0, 10);
}

const guardianRow = (userId: string) => ({
  user_id: userId,
  position: 0,
  first_name: 'Paul',
  last_name: 'Bidegain',
  phone: '0612345678',
  email: null,
});

describe('GET /profil', () => {
  it('401 sans session', async () => {
    const h = harness();
    const res = await h.client()('/api/profil');
    expect(res.status).toBe(401);
  });

  it('compte sans rôle : listes vides et aucun mot de passe', async () => {
    const h = harness();
    await seed(h);
    const res = await (await login(h))('/api/profil');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('password');
    const { profile } = JSON.parse(text);
    expect(profile).toMatchObject({
      email: 'sophie@x.fr',
      roles: [],
      category: null,
      teams: [],
      diplomas: [],
      guardians: [],
      minor: false,
    });
  });

  it('renvoie la catégorie et les équipes nommées', async () => {
    const h = harness();
    const id = await seed(h);
    h.db.categories.push({
      id: 'c1',
      name: 'Séniors',
      created_at: '',
      updated_at: '',
    });
    h.db.teams.push({
      id: 't1',
      category_id: 'c1',
      name: 'Séniors F',
      created_at: '',
      updated_at: '',
    });
    h.db.userTeams.push({ user_id: id, team_id: 't1' });
    h.db.users[0].category_id = 'c1';
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.category).toEqual({ id: 'c1', name: 'Séniors' });
    expect(profile.teams).toEqual([{ id: 't1', name: 'Séniors F' }]);
  });

  it('inclut les diplômes périmés et sans date', async () => {
    const h = harness();
    const id = await seed(h);
    h.db.setValidityYears('UC_REGLE', 2);
    h.db.setValidityYears('AJ', 2);
    h.db.userDiplomas.push(
      { user_id: id, diploma: 'UC_REGLE', obtained_at: yearsAgo(3) },
      { user_id: id, diploma: 'AJ', obtained_at: null },
    );
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    const byCode = Object.fromEntries(profile.diplomas.map((d) => [d.code, d]));
    expect(byCode['UC_REGLE'].validity).toBe('invalid');
    expect(byCode['UC_REGLE'].expiresAt).toEqual(expect.any(String));
    expect(byCode['AJ'].validity).toBe('missing-date');
  });

  it('masque les contacts d’un majeur, renvoie ceux d’un mineur', async () => {
    const adult = harness();
    const adultId = await seed(adult);
    adult.db.userGuardians.push(guardianRow(adultId));
    const a = (await (
      await (
        await login(adult)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(a.profile.guardians).toEqual([]);

    const minor = harness();
    const minorId = await seed(minor, yearsAgo(12));
    minor.db.userGuardians.push(guardianRow(minorId));
    const m = (await (
      await (
        await login(minor)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(m.profile.minor).toBe(true);
    expect(m.profile.guardians).toEqual([
      {
        firstName: 'Paul',
        lastName: 'Bidegain',
        phone: '0612345678',
        email: null,
      },
    ]);
  });

  it('401 si le compte a été supprimé après la connexion', async () => {
    const h = harness();
    await seed(h);
    const cli = await login(h);
    const before = h.kv.size;
    h.db.users.length = 0;
    const res = await cli('/api/profil');
    expect(res.status).toBe(401);
    expect(h.kv.size).toBe(before - 1);
    expect(res.headers.get('set-cookie')).toMatch(
      /pumas_session=;.*Max-Age=0/i,
    );
  });
});
