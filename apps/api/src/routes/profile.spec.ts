import type { ProfileResponse } from '@pumas/shared-contracts';
import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository, hasAccess } from '../auth/users';
import { hashPassword } from '../auth/password';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import { createSession } from '../auth/session';
import { signedCookieFor } from '../testing/signed-cookie';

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
    guardians: [],
    ...overrides,
  });
  const contact = {
    firstName: 'Paul',
    lastName: 'Bidegain',
    phone: '0612345678',
    email: null,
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

  it('majeur qui se déclare mineur avec un contact : 200, contact enregistré', async () => {
    const h = harness();
    const id = await seed(h);
    const res = await put(
      await login(h),
      body({ birthDate: yearsAgo(14), guardians: [contact] }),
    );
    expect(res.status).toBe(200);
    const { profile } = (await res.json()) as ProfileResponse;
    expect(profile.minor).toBe(true);
    expect(profile.guardians).toEqual([contact]);
    expect(h.db.userGuardians).toEqual([
      {
        user_id: id,
        position: 1,
        first_name: 'Paul',
        last_name: 'Bidegain',
        phone: '0612345678',
        email: null,
      },
    ]);
  });

  it('majeur qui envoie des contacts : 200, aucun contact enregistré', async () => {
    const h = harness();
    const id = await seed(h);
    h.db.userGuardians.push(guardianRow(id));
    const res = await put(await login(h), body({ guardians: [contact] }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as ProfileResponse).profile.guardians).toEqual(
      [],
    );
    expect(h.db.userGuardians).toEqual([]);
  });

  it.each([
    ['3 contacts', { guardians: [contact, contact, contact] }],
    [
      'contact sans téléphone ni email',
      { guardians: [{ ...contact, phone: null }] },
    ],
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
