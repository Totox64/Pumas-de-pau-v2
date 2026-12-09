import { vi } from 'vitest';
import type { ProfileResponse } from '@pumas/shared-contracts';
import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository, hasAccess } from '../auth/users';
import { hashPassword } from '../auth/password';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import { createSession } from '../auth/session';
import { signedCookieFor } from '../testing/signed-cookie';
import { seedAccount, seedLink } from '../testing/family-seed';
import { yearsAgo as seedYearsAgo } from '../testing/family-seed';

function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const kv = new FakeKVNamespace();
  const env = {
    DB: db,
    SESSIONS: kv,
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
  function client(initialCookie = '') {
    let cookie = initialCookie;
    async function request(
      path: string,
      init: RequestInit = {},
    ): Promise<Response> {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      const res = await app.request(path, { ...init, headers }, env);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return res;
    }
    return Object.assign(request, { cookie: () => cookie });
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

describe('GET /profil : famille', () => {
  it('GET /profil d’un majeur liste ses enfants, le plus récent d’abord', async () => {
    const h = harness();
    const id = await seed(h, seedYearsAgo(40));
    await seedAccount(h.db, {
      id: 'older',
      firstName: 'Ana',
      birthDate: seedYearsAgo(10),
    });
    await seedAccount(h.db, {
      id: 'younger',
      firstName: 'Bea',
      birthDate: seedYearsAgo(5),
    });
    seedLink(h.db, 'older', id);
    seedLink(h.db, 'younger', id);
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.children.map((c) => c.id)).toEqual(['younger', 'older']);
    expect(profile.parents).toEqual([]);
  });

  it('GET /profil ne liste pas l’enfant majeur avec accès', async () => {
    const h = harness();
    const id = await seed(h, seedYearsAgo(50));
    await seedAccount(h.db, { id: 'grown', birthDate: seedYearsAgo(25) });
    seedLink(h.db, 'grown', id);
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.children).toEqual([]);
  });

  it('GET /profil d’un mineur relié nomme ses parents', async () => {
    const h = harness();
    const id = await seed(h, seedYearsAgo(14));
    await seedAccount(h.db, {
      id: 'mum',
      firstName: 'Marie',
      lastName: 'Bidegain',
      birthDate: seedYearsAgo(44),
    });
    seedLink(h.db, id, 'mum');
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.parents).toEqual([
      { firstName: 'Marie', lastName: 'Bidegain' },
    ]);
    expect(profile.children).toEqual([]);
  });

  it('GET /profil d’un majeur ne nomme plus ses parents', async () => {
    const h = harness();
    const id = await seed(h, seedYearsAgo(30));
    await seedAccount(h.db, { id: 'mum', birthDate: seedYearsAgo(60) });
    seedLink(h.db, id, 'mum');
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.parents).toEqual([]);
  });
});

/**
 * D1 caps the queries of one invocation (50 on the free tier, DT-002): the
 * family must cost the same whatever the number of children.
 */
describe('/profil : requêtes D1 bornées', () => {
  const D1_QUERY_LIMIT = 50;

  /** A parent with ten minors, each with a team and a second parent. */
  async function tenChildren(h: ReturnType<typeof harness>): Promise<string> {
    const id = await seed(h, seedYearsAgo(40));
    h.db.categories.push({
      id: 'c1',
      name: 'U12',
      created_at: '',
      updated_at: '',
    });
    h.db.teams.push({
      id: 't1',
      category_id: 'c1',
      name: 'U12 mixte',
      created_at: '',
      updated_at: '',
    });
    for (let i = 0; i < 10; i++) {
      await seedAccount(h.db, { id: `kid${i}`, birthDate: seedYearsAgo(10) });
      await seedAccount(h.db, {
        id: `other${i}`,
        firstName: `Autre${i}`,
        birthDate: seedYearsAgo(40),
      });
      h.db.userTeams.push({ user_id: `kid${i}`, team_id: 't1' });
      seedLink(h.db, `kid${i}`, `other${i}`);
      seedLink(h.db, `kid${i}`, id);
    }
    return id;
  }

  it('GET /profil d’un parent de dix enfants à deux parents', async () => {
    const h = harness();
    await tenChildren(h);
    const cli = await login(h);
    const prepare = vi.spyOn(h.db, 'prepare');

    const res = await cli('/api/profil');

    expect(res.status).toBe(200);
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(D1_QUERY_LIMIT);
    const { profile } = (await res.json()) as ProfileResponse;
    expect(profile.children).toHaveLength(10);
    expect(profile.children[0]).toMatchObject({
      teams: [{ id: 't1', name: 'U12 mixte' }],
      otherParent: { firstName: 'Autre9', lastName: 'Nom' },
    });
    for (const child of profile.children)
      expect(child).not.toHaveProperty('category');
  });

  it('PUT /profil d’un parent de dix enfants à deux parents', async () => {
    const h = harness();
    await tenChildren(h);
    const cli = await login(h);
    const prepare = vi.spyOn(h.db, 'prepare');

    const res = await cli('/api/profil', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Sophie',
        lastName: 'Bidegain',
        birthDate: seedYearsAgo(41),
        email: 'sophie@x.fr',
        contactDetails: {
          phone: '0645217890',
          address: null,
          enteredContacts: [{ name: 'Jean Bidegain', phone: '0612345678' }],
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(D1_QUERY_LIMIT);
  });
});

describe('/profil : coordonnées et contacts d’urgence', () => {
  const contactDetails = {
    phone: '06 45 21 78 90',
    address: {
      street: '12 rue des Pyrénées',
      postalCode: '64000',
      city: 'Pau',
    },
    enteredContacts: [
      { name: 'Jean Bidegain', phone: '06.12.34.56.78' },
      { name: 'Ana Etche', phone: '+34 612 345 678' },
    ],
  };
  const saved = {
    phone: '0645217890',
    address: {
      street: '12 rue des Pyrénées',
      postalCode: '64000',
      city: 'Pau',
    },
    enteredContacts: [
      { name: 'Jean Bidegain', phone: '0612345678' },
      { name: 'Ana Etche', phone: '+34612345678' },
    ],
    emergencyContacts: [
      { name: 'Jean Bidegain', phone: '0612345678', parentId: null },
      { name: 'Ana Etche', phone: '+34612345678', parentId: null },
    ],
  };
  const identity = {
    firstName: 'Sophie',
    lastName: 'Bidegain',
    birthDate: '1987-07-02',
    email: 'sophie@x.fr',
  };

  function put(
    cli: ReturnType<ReturnType<typeof harness>['client']>,
    payload: unknown,
  ): Promise<Response> {
    return cli('/api/profil', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  it('PUT /profil avec les coordonnées : normalisées dans la réponse et relues par GET', async () => {
    const h = harness();
    await seed(h);
    const cli = await login(h);

    const res = await put(cli, { ...identity, contactDetails });

    expect(res.status).toBe(200);
    expect(
      ((await res.json()) as ProfileResponse).profile.contactDetails,
    ).toEqual(saved);
    const { profile } = (await (
      await cli('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.contactDetails).toEqual(saved);
  });

  it('PUT /profil sans coordonnées laisse celles enregistrées intactes', async () => {
    const h = harness();
    await seed(h);
    const cli = await login(h);
    await put(cli, { ...identity, contactDetails });

    const res = await put(cli, { ...identity, firstName: 'Sophia' });

    expect(res.status).toBe(200);
    const { profile } = (await res.json()) as ProfileResponse;
    expect(profile.firstName).toBe('Sophia');
    expect(profile.contactDetails).toEqual(saved);
  });

  it('PUT /profil avec un téléphone invalide : 400, rien d’écrit (ni l’identité)', async () => {
    const h = harness();
    await seed(h);
    const before = { ...h.db.users[0] };

    const res = await put(await login(h), {
      ...identity,
      firstName: 'Sophia',
      contactDetails: { ...contactDetails, phone: '123' },
    });

    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );
    expect(h.db.users[0]).toEqual(before);
  });

  it('GET et PUT /profil ne mettent rien en cache', async () => {
    const h = harness();
    await seed(h);
    const cli = await login(h);

    const putRes = await put(cli, { ...identity, contactDetails });
    const getRes = await cli('/api/profil');

    expect(putRes.headers.get('cache-control')).toBe('no-store');
    expect(getRes.headers.get('cache-control')).toBe('no-store');
  });

  it('GET /profil d’un mineur sans contact saisi : le parent qui a un numéro devient contact', async () => {
    const h = harness();
    const id = await seed(h, seedYearsAgo(14));
    await seedAccount(h.db, {
      id: 'mum',
      firstName: 'Marie',
      lastName: 'Bidegain',
      birthDate: seedYearsAgo(44),
    });
    await seedAccount(h.db, {
      id: 'dad',
      firstName: 'Paul',
      lastName: 'Bidegain',
      birthDate: seedYearsAgo(45),
    });
    seedLink(h.db, id, 'mum');
    seedLink(h.db, id, 'dad');
    const dad = h.db.users.find((u) => u.id === 'dad');
    if (!dad) throw new Error('missing parent');
    dad.phone = '0611223344';
    dad.address_street = '3 rue du Parc';
    dad.address_postal_code = '64000';
    dad.address_city = 'Pau';

    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;

    expect(profile.contactDetails.emergencyContacts).toEqual([
      { name: 'Paul Bidegain', phone: '0611223344', parentId: 'dad' },
    ]);
    expect(profile.parents[0]).toEqual({
      firstName: 'Marie',
      lastName: 'Bidegain',
    });
    expect(profile.parents[1]).toEqual({
      firstName: 'Paul',
      lastName: 'Bidegain',
    });
  });

  it('GET /profil d’un adulte : seuls ses contacts saisis, pas ceux de ses parents', async () => {
    const h = harness();
    const id = await seed(h, seedYearsAgo(30));
    await seedAccount(h.db, { id: 'mum', birthDate: seedYearsAgo(60) });
    seedLink(h.db, id, 'mum');
    const mum = h.db.users.find((u) => u.id === 'mum');
    if (!mum) throw new Error('missing parent');
    mum.phone = '0611223344';
    const me = h.db.users.find((u) => u.id === id);
    if (!me) throw new Error('missing account');
    me.emergency_contact1_name = 'Jean Bidegain';
    me.emergency_contact1_phone = '0612345678';

    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;

    expect(profile.contactDetails.emergencyContacts).toEqual([
      { name: 'Jean Bidegain', phone: '0612345678', parentId: null },
    ]);
  });
});

describe('PUT /profil : enfants', () => {
  it('PUT /profil refuse de rendre mineur un compte qui a des enfants', async () => {
    const h = harness();
    const adultBirthDate = seedYearsAgo(40);
    const id = await seed(h, adultBirthDate);
    await seedAccount(h.db, { id: 'kid', birthDate: seedYearsAgo(8) });
    seedLink(h.db, 'kid', id);
    const res = await (
      await login(h)
    )('/api/profil', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Sophie',
        lastName: 'Bidegain',
        birthDate: seedYearsAgo(15),
        email: 'sophie@x.fr',
      }),
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'HAS_CHILDREN_FORBIDDEN',
    );
    expect(h.db.users.find((u) => u.id === id)?.birth_date).toBe(
      adultBirthDate,
    );
  });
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
      teams: [],
      diplomas: [],
      minor: false,
    });
    expect(profile).not.toHaveProperty('category');
  });

  it('renvoie les équipes nommées, sans catégorie', async () => {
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
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile).not.toHaveProperty('category');
    expect(profile.teams).toEqual([{ id: 't1', name: 'Séniors F' }]);
  });

  it('le profil liste les équipes jouées', async () => {
    const h = harness();
    const id = await seed(h);
    h.db.categories.push({
      id: 'c1',
      name: 'Jeunes',
      created_at: '',
      updated_at: '',
    });
    for (const [tid, name] of [
      ['t1', 'U12'],
      ['t2', 'U15'],
    ]) {
      h.db.teams.push({
        id: tid,
        category_id: 'c1',
        name,
        created_at: '',
        updated_at: '',
      });
    }
    h.db.userTeams.push({ user_id: id, team_id: 't1' });
    h.db.userPlayedTeams.push({ user_id: id, team_id: 't2' });
    const { profile } = (await (
      await (
        await login(h)
      )('/api/profil')
    ).json()) as ProfileResponse;
    expect(profile.playedTeams).toEqual([{ id: 't2', name: 'U15' }]);
    expect(profile.teams).toEqual([{ id: 't1', name: 'U12' }]);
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

describe('GET /profil — compte sans accès', () => {
  it('GET /profil répond 401 pour un compte sans accès', async () => {
    const h = harness();
    await seed(h);
    const cli = await login(h);
    const row = h.db.users[0];
    row.email = null;
    row.password_hash = null;
    row.password_salt = null;
    row.password_iterations = null;
    const res = await cli('/api/profil');
    expect(res.status).toBe(401);
  });
});

describe('PUT /profil', () => {
  const adultBirthDate = '1987-07-02';
  const body = (overrides: Record<string, unknown> = {}) => ({
    firstName: 'Sophie',
    lastName: 'Bidegain',
    birthDate: adultBirthDate,
    email: 'sophie@x.fr',
    ...overrides,
  });

  function put(
    cli: ReturnType<ReturnType<typeof harness>['client']>,
    payload: unknown,
  ): Promise<Response> {
    return cli('/api/profil', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  async function errorCode(res: Response): Promise<string> {
    return ((await res.json()) as { error: { code: string } }).error.code;
  }

  it('401 sans session', async () => {
    const h = harness();
    await seed(h);
    const res = await put(h.client(), body());
    expect(res.status).toBe(401);
  });

  it('remplace prénom, nom et date ; ignore rôles, licence et équipes', async () => {
    const h = harness();
    const id = await seed(h);
    h.db.userRoles.push({ user_id: id, role: 'officiel' });
    h.db.userTeams.push({ user_id: id, team_id: 't0' });
    h.db.users[0].licence_number = 42;
    const res = await put(
      await login(h),
      body({
        firstName: ' Sophia ',
        lastName: 'Etcheverry',
        birthDate: '1988-01-15',
        roles: ['bureau-admin'],
        licenceNumber: 1,
        teamIds: ['t1'],
      }),
    );
    expect(res.status).toBe(200);
    const { profile } = (await res.json()) as ProfileResponse;
    expect(profile).toMatchObject({
      firstName: 'Sophia',
      lastName: 'Etcheverry',
      birthDate: '1988-01-15',
      roles: ['officiel'],
      licenceNumber: 42,
    });
    expect(h.db.users[0]).toMatchObject({
      first_name: 'Sophia',
      last_name: 'Etcheverry',
      birth_date: '1988-01-15',
      licence_number: 42,
    });
    expect(h.db.userRoles).toEqual([{ user_id: id, role: 'officiel' }]);
    expect(h.db.userTeams).toEqual([{ user_id: id, team_id: 't0' }]);
  });

  it('email identique à la casse et aux espaces près : pas de mot de passe exigé', async () => {
    const h = harness();
    await seed(h);
    const res = await put(await login(h), body({ email: ' Sophie@X.fr ' }));
    expect(res.status).toBe(200);
    expect(h.db.users[0].email).toBe('sophie@x.fr');
  });

  it('changement d’email : 403 sans mot de passe ou avec un mauvais, 200 avec le bon', async () => {
    const h = harness();
    await seed(h);
    const cli = await login(h);
    const missing = await put(cli, body({ email: 'new@x.fr' }));
    expect(missing.status).toBe(403);
    expect(await missing.json()).toEqual({
      error: {
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Mot de passe actuel incorrect.',
      },
    });
    const wrong = await put(
      cli,
      body({ email: 'new@x.fr', currentPassword: 'wrong-password' }),
    );
    expect(wrong.status).toBe(403);
    expect(await errorCode(wrong)).toBe('INVALID_CURRENT_PASSWORD');
    expect(h.db.users[0].email).toBe('sophie@x.fr');

    const ok = await put(
      cli,
      body({ email: 'New@X.fr', currentPassword: 'password123' }),
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as ProfileResponse).profile.email).toBe(
      'new@x.fr',
    );
    const relogin = await h.client()('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'new@x.fr', password: 'password123' }),
    });
    expect(relogin.status).toBe(200);
  });

  it('email d’un autre compte : mauvais mot de passe → 403, bon → 409 sans rien modifier', async () => {
    const h = harness();
    await seed(h);
    await h.repo.create({
      email: 'other@x.fr',
      password: await hashPassword('password456'),
      firstName: 'Other',
      lastName: 'Account',
      birthDate: adultBirthDate,
    });
    const cli = await login(h);
    const wrong = await put(
      cli,
      body({
        firstName: 'Changed',
        email: 'other@x.fr',
        currentPassword: 'wrong-password',
      }),
    );
    expect(wrong.status).toBe(403);
    expect(await errorCode(wrong)).toBe('INVALID_CURRENT_PASSWORD');

    const taken = await put(
      cli,
      body({
        firstName: 'Changed',
        email: 'other@x.fr',
        currentPassword: 'password123',
      }),
    );
    expect(taken.status).toBe(409);
    expect(await taken.json()).toEqual({
      error: {
        code: 'EMAIL_ALREADY_USED',
        message: 'Cet email est déjà utilisé.',
      },
    });
    const sophie = h.db.users.find((u) => u.email === 'sophie@x.fr');
    expect(sophie?.first_name).toBe('Sophie');
  });

  it('mineur qui se déclare majeur : 403 MINOR_TO_ADULT_FORBIDDEN, date inchangée', async () => {
    const h = harness();
    const minorBirthDate = yearsAgo(14);
    await seed(h, minorBirthDate);
    const res = await put(await login(h), body({ birthDate: '1990-03-01' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: {
        code: 'MINOR_TO_ADULT_FORBIDDEN',
        message:
          'Seul le bureau peut modifier cette date de naissance. Contactez le bureau du club.',
      },
    });
    expect(h.db.users[0].birth_date).toBe(minorBirthDate);
  });

  it.each([
    ['prénom vide', { firstName: ' ' }],
    ['currentPassword non-chaîne', { currentPassword: 42 }],
  ])('400 VALIDATION_ERROR : %s', async (_label, overrides) => {
    const h = harness();
    const minorBirthDate = yearsAgo(14);
    await seed(h, minorBirthDate);
    const res = await put(
      await login(h),
      body({ birthDate: minorBirthDate, ...overrides }),
    );
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe('VALIDATION_ERROR');
  });

  it('401 si le compte a été supprimé après la connexion', async () => {
    const h = harness();
    await seed(h);
    const cli = await login(h);
    h.db.users.length = 0;
    const res = await put(cli, body());
    expect(res.status).toBe(401);
  });
});

describe('PUT /profil/mot-de-passe', () => {
  const put = (
    cli: Awaited<ReturnType<typeof login>>,
    body: unknown,
  ): Promise<Response> =>
    cli('/api/profil/mot-de-passe', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const tryLogin = async (h: ReturnType<typeof harness>, password: string) =>
    (
      await h.client()('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'sophie@x.fr', password }),
      })
    ).status;

  it('401 sans session', async () => {
    const h = harness();
    const res = await put(h.client(), {
      currentPassword: 'password123',
      newPassword: 'nouveau-mdp-1',
    });
    expect(res.status).toBe(401);
  });

  it('change le mot de passe, tourne la session courante et révoque toutes les autres', async () => {
    const h = harness();
    await seed(h);
    const a = await login(h);
    const b = await login(h);
    const oldCookie = a.cookie();

    const res = await put(a, {
      currentPassword: 'password123',
      newPassword: 'nouveau-mdp-1',
    });

    expect(res.status).toBe(204);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^pumas_session=[^;]+/);
    expect(a.cookie()).not.toBe(oldCookie);
    expect((await a('/api/profil')).status).toBe(200);
    expect((await b('/api/profil')).status).toBe(401);
    expect((await h.client(oldCookie)('/api/profil')).status).toBe(401);
    expect(await tryLogin(h, 'password123')).toBe(401);
    expect(await tryLogin(h, 'nouveau-mdp-1')).toBe(200);
  });

  it('refuse une session créée à partir d’un enregistrement antérieur au changement (course login)', async () => {
    const h = harness();
    const id = await seed(h);
    const staleRecord = await h.repo.findById(id);
    if (!staleRecord || !hasAccess(staleRecord))
      throw new Error('missing user');
    const a = await login(h);
    const res = await put(a, {
      currentPassword: 'password123',
      newPassword: 'nouveau-mdp-1',
    });
    expect(res.status).toBe(204);

    const sid = await createSession(
      h.kv as unknown as KVNamespace,
      staleRecord,
    );
    const signed = await signedCookieFor(sid);
    expect((await h.client(signed)('/api/profil')).status).toBe(401);
  });

  it('mauvais mot de passe actuel : 403, ancien mot de passe inchangé, autres sessions intactes', async () => {
    const h = harness();
    await seed(h);
    const a = await login(h);
    const b = await login(h);

    const res = await put(a, {
      currentPassword: 'faux-mot-de-passe',
      newPassword: 'nouveau-mdp-1',
    });

    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'INVALID_CURRENT_PASSWORD',
    );
    expect((await b('/api/profil')).status).toBe(200);
    expect(await tryLogin(h, 'password123')).toBe(200);
    expect(await tryLogin(h, 'nouveau-mdp-1')).toBe(401);
  });

  const seedReset = async (h: ReturnType<typeof harness>, userId: string) => {
    const resets = new PasswordResetRepository(h.db as unknown as D1Database);
    const now = Date.now();
    await resets.createLink({
      userId,
      tokenHash: 'hash-1',
      now: new Date(now).toISOString(),
      expiresAt: new Date(now + 60_000).toISOString(),
    });
    await resets.recordRequest('sophie@x.fr', new Date(now).toISOString());
  };

  it('changement réussi : demande et lien du compte supprimés, 204 et rotation inchangés', async () => {
    const h = harness();
    const id = await seed(h);
    const a = await login(h);
    await seedReset(h, id);
    const oldCookie = a.cookie();

    const res = await put(a, {
      currentPassword: 'password123',
      newPassword: 'nouveau-mdp-1',
    });

    expect(res.status).toBe(204);
    expect(a.cookie()).not.toBe(oldCookie);
    expect((await a('/api/profil')).status).toBe(200);
    expect(h.db.passwordResetRequests).toHaveLength(0);
    expect(h.db.passwordResetLinks).toHaveLength(0);
  });

  it('mot de passe actuel refusé (403) : demande et lien intacts', async () => {
    const h = harness();
    const id = await seed(h);
    const a = await login(h);
    await seedReset(h, id);

    const res = await put(a, {
      currentPassword: 'faux-mot-de-passe',
      newPassword: 'nouveau-mdp-1',
    });

    expect(res.status).toBe(403);
    expect(h.db.passwordResetRequests).toHaveLength(1);
    expect(h.db.passwordResetLinks).toHaveLength(1);
  });

  it('nouveau mot de passe de 7 caractères : 400', async () => {
    const h = harness();
    await seed(h);
    const a = await login(h);

    const res = await put(a, {
      currentPassword: 'password123',
      newPassword: '1234567',
    });

    expect(res.status).toBe(400);
    expect(await tryLogin(h, 'password123')).toBe(200);
  });

  it('corps invalide : 400', async () => {
    const h = harness();
    await seed(h);
    const a = await login(h);
    expect((await put(a, { currentPassword: 'password123' })).status).toBe(400);
    expect((await put(a, { currentPassword: 1, newPassword: 2 })).status).toBe(
      400,
    );
  });

  it('401 si le compte a été supprimé après la connexion', async () => {
    const h = harness();
    await seed(h);
    const a = await login(h);
    h.db.users.length = 0;
    const res = await put(a, {
      currentPassword: 'password123',
      newPassword: 'nouveau-mdp-1',
    });
    expect(res.status).toBe(401);
  });
});
