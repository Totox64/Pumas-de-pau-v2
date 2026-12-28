import { vi } from 'vitest';
import { createApp } from '../app';
import { createSession } from '../auth/session';
import { signedCookieFor } from '../testing/signed-cookie';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository, hasAccess } from '../auth/users';
import { hashPassword } from '../auth/password';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import type {
  AccountDto,
  Role,
  UpdateAccountRequest,
} from '@pumas/shared-contracts';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';

vi.mock('../attendance/team-joined-convocation', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../attendance/team-joined-convocation')
  >()),
  convenePlayerOfGainedTeams: vi.fn().mockResolvedValue(undefined),
}));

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

function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

const BASE: UpdateAccountRequest = {
  firstName: 'Sophie',
  lastName: 'Bidegain',
  birthDate: '1987-07-02',
  licenceNumber: null,
  teamIds: [],
  roles: [],
};

async function seed(
  repo: UserRepository,
  email: string,
  roles: Role[],
): Promise<string> {
  const u = await repo.create({
    email,
    password: await hashPassword('password123'),
    firstName: 'Sophie',
    lastName: 'Bidegain',
    birthDate: '1987-07-02',
  });
  await repo.updateAccount(u.id, { ...BASE, playedTeamIds: [], roles });
  return u.id;
}

async function loginAs(h: ReturnType<typeof harness>, email: string) {
  const cli = h.client();
  await cli(
    '/api/auth/login',
    json('POST', { email, password: 'password123' }),
  );
  return cli;
}

describe('/users — accès', () => {
  it('401 anonyme, 403 coach, 200 bureau-admin sur GET /users', async () => {
    const h = harness();
    await seed(h.repo, 'coach@x.fr', ['coach']);
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    expect((await h.client()('/api/users')).status).toBe(401);
    expect((await (await loginAs(h, 'coach@x.fr'))('/api/users')).status).toBe(
      403,
    );
    const res = await (await loginAs(h, 'admin@x.fr'))('/api/users');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      accounts: { email: string; age: number; roles: string[] }[];
    };
    expect(body.accounts.map((a) => a.email)).toEqual([
      'admin@x.fr',
      'coach@x.fr',
    ]);
    expect(body.accounts[0].roles).toEqual(['bureau-admin']);
    expect(typeof body.accounts[0].age).toBe('number');
    // The reset state fields are the only ones allowed to mention "password".
    expect(
      JSON.stringify(body).replaceAll(/"passwordReset\w+"/g, ''),
    ).not.toContain('password');
    expect(JSON.stringify(body)).not.toMatch(/"(token|tokenHash|token_hash)"/);
  });
});

describe('PUT /users/:id', () => {
  it('remplace tous les champs éditables (200)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', []);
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
    const admin = await loginAs(h, 'admin@x.fr');
    const res = await admin(
      `/api/users/${target}`,
      json('PUT', {
        ...BASE,
        licenceNumber: 98233,
        teamIds: ['t1'],
        roles: ['coach', 'officiel'],
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      account: { roles: string[]; teamIds: string[]; licenceNumber: number };
    };
    expect(body.account.roles).toEqual(['coach', 'officiel']);
    expect(body.account.teamIds).toEqual(['t1']);
    expect(body.account.licenceNumber).toBe(98233);
  });

  it('ignore un categoryId encore envoyé (200)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');
    const res = await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, categoryId: 'nope' }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { account: Record<string, unknown> };
    expect(body.account).not.toHaveProperty('categoryId');
  });

  it('400 VALIDATION_ERROR : nom vide, date invalide, rôle inconnu, licence non entière', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');
    for (const bad of [
      { ...BASE, lastName: '  ' },
      { ...BASE, birthDate: '2015-02-30' },
      { ...BASE, roles: ['coach-staff'] },
      { ...BASE, roles: ['arbitre'] },
      { ...BASE, licenceNumber: 12.5 },
      { ...BASE, teamIds: 'nope' },
    ]) {
      const res = await admin(`/api/users/${target}`, json('PUT', bad));
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });
    }
  });

  it('404 USER_NOT_FOUND et 404 NOT_FOUND (équipe)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');
    expect((await admin('/api/users/ghost', json('PUT', BASE))).status).toBe(
      404,
    );
    const team = await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, teamIds: ['nope'] }),
    );
    expect(team.status).toBe(404);
    await expect(team.json()).resolves.toEqual({
      error: { code: 'NOT_FOUND', message: 'Équipe introuvable.' },
    });
  });

  it('409 LICENCE_ALREADY_USED', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const a = await seed(h.repo, 'a@x.fr', []);
    const b = await seed(h.repo, 'b@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');
    await admin(`/api/users/${a}`, json('PUT', { ...BASE, licenceNumber: 42 }));
    const res = await admin(
      `/api/users/${b}`,
      json('PUT', { ...BASE, licenceNumber: 42 }),
    );
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'LICENCE_ALREADY_USED', message: expect.any(String) },
    });
  });

  it('403 SELF_DEMOTION_FORBIDDEN quand l’appelant retire son propre bureau-admin', async () => {
    const h = harness();
    const me = await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    await seed(h.repo, 'other@x.fr', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');
    const res = await admin(
      `/api/users/${me}`,
      json('PUT', { ...BASE, roles: ['coach'] }),
    );
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'SELF_DEMOTION_FORBIDDEN', message: expect.any(String) },
    });
    // keeping one's role while changing something else stays allowed
    expect(
      (
        await admin(
          `/api/users/${me}`,
          json('PUT', { ...BASE, roles: ['bureau-admin', 'coach'] }),
        )
      ).status,
    ).toBe(200);
  });

  it('409 LAST_ADMIN_FORBIDDEN quand on retire le dernier bureau-admin', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const other = await seed(h.repo, 'other@x.fr', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');
    // removing other is allowed: admin@x.fr remains
    expect(
      (await admin(`/api/users/${other}`, json('PUT', { ...BASE, roles: [] })))
        .status,
    ).toBe(200);
    // admin@x.fr is now the last one; a second admin tries to demote them
    const secondId = await seed(h.repo, 'second@x.fr', ['bureau-admin']);
    const second = await loginAs(h, 'second@x.fr');
    await h.repo.updateAccount(secondId, {
      ...BASE,
      playedTeamIds: [],
      roles: [],
    }); // second is no longer admin in the database but its session still is
    const adminRow = await h.repo.findByEmail('admin@x.fr');
    if (!adminRow) throw new Error('admin@x.fr introuvable après seed');
    const me = adminRow.id;
    const res = await second(
      `/api/users/${me}`,
      json('PUT', { ...BASE, roles: [] }),
    );
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'LAST_ADMIN_FORBIDDEN', message: expect.any(String) },
    });
  });

  it('révoque les sessions du compte quand ses rôles changent, pas sinon', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', ['coach']);
    const admin = await loginAs(h, 'admin@x.fr');

    // changing anything but the roles does not revoke the session
    const targetKeep = await loginAs(h, 't@x.fr');
    expect(
      (
        await admin(
          `/api/users/${target}`,
          json('PUT', { ...BASE, roles: ['coach'], firstName: 'Marie' }),
        )
      ).status,
    ).toBe(200);
    expect((await targetKeep('/api/auth/me')).status).toBe(200);

    // removing/changing a role immediately revokes the account's sessions
    const targetLoseRole = await loginAs(h, 't@x.fr');
    expect(
      (
        await admin(
          `/api/users/${target}`,
          json('PUT', { ...BASE, roles: ['officiel'] }),
        )
      ).status,
    ).toBe(200);
    expect((await targetLoseRole('/api/auth/me')).status).toBe(401);
  });

  it('révoque aussi une session créée depuis un enregistrement antérieur au changement de rôles (course login)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', ['coach']);
    const staleRecord = await h.repo.findById(target);
    if (!staleRecord || !hasAccess(staleRecord))
      throw new Error('missing user');
    const admin = await loginAs(h, 'admin@x.fr');

    expect(
      (
        await admin(
          `/api/users/${target}`,
          json('PUT', { ...BASE, roles: ['officiel'] }),
        )
      ).status,
    ).toBe(200);

    const sid = await createSession(
      h.kv as unknown as KVNamespace,
      staleRecord,
    );
    const stale = h.client();
    const res = await stale('/api/auth/me', {
      headers: { cookie: await signedCookieFor(sid) },
    });
    expect(res.status).toBe(401);
  });
});

describe('/users — périmètre officiel-admin', () => {
  it('GET /users : bureau-admin reçoit tous les comptes avec diplômes, sans champ scope ; officiel-admin seul reçoit 403', async () => {
    const h = harness();
    const official = await seed(h.repo, 'off@x.fr', ['officiel', 'coach']);
    await h.repo.replaceDiplomas(official, [
      { code: 'AF1', obtainedAt: '2024-05-01' },
      { code: 'SF1', obtainedAt: null },
    ]);
    await seed(h.repo, 'none@x.fr', []);
    await seed(h.repo, 'oa@x.fr', ['officiel-admin']);
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);

    const res = await (await loginAs(h, 'admin@x.fr'))('/api/users');
    expect(res.status).toBe(200);
    const all = (await res.json()) as Record<string, unknown> & {
      accounts: { email: string; diplomas: unknown[] }[];
    };
    expect(Object.keys(all)).toEqual(['accounts']);
    for (const account of all.accounts)
      expect(account).not.toHaveProperty('categoryId');
    expect(all.accounts.map((a) => a.email).sort()).toEqual([
      'admin@x.fr',
      'none@x.fr',
      'oa@x.fr',
      'off@x.fr',
    ]);
    expect(all.accounts.find((a) => a.email === 'off@x.fr')?.diplomas).toEqual([
      { code: 'AF1', obtainedAt: '2024-05-01' },
      { code: 'SF1', obtainedAt: null },
    ]);

    expect((await (await loginAs(h, 'oa@x.fr'))('/api/users')).status).toBe(
      403,
    );
  });

  it('officiel-admin : édite les diplômes des comptes avec rôle officiel ou coach OU au moins un diplôme ; un compte sans l’un ni l’autre reste 404', async () => {
    const h = harness();
    const official = await seed(h.repo, 'off@x.fr', ['officiel']);
    const coach = await seed(h.repo, 'coach@x.fr', ['coach']);
    await h.repo.replaceDiplomas(coach, [
      { code: 'DFA', obtainedAt: '2023-06-11' },
    ]);
    const newCoach = await seed(h.repo, 'nc@x.fr', ['coach']);
    const outsider = await seed(h.repo, 'j@x.fr', []);
    await seed(h.repo, 'oa@x.fr', ['officiel-admin']);
    const oa = await loginAs(h, 'oa@x.fr');
    expect(
      (
        await oa(
          `/api/users/${official}/diplomas`,
          json('PUT', { diplomas: [{ code: 'AF1', obtainedAt: null }] }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await oa(
          `/api/users/${coach}/diplomas`,
          json('PUT', {
            diplomas: [{ code: 'DFA', obtainedAt: '2024-06-11' }],
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await oa(
          `/api/users/${newCoach}/diplomas`,
          json('PUT', { diplomas: [{ code: 'DFA', obtainedAt: null }] }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await oa(
          `/api/users/${outsider}/diplomas`,
          json('PUT', { diplomas: [{ code: 'DFA', obtainedAt: null }] }),
        )
      ).status,
    ).toBe(404);
  });

  it('GET /users : 403 pour un officiel simple', async () => {
    const h = harness();
    await seed(h.repo, 'off@x.fr', ['officiel']);
    expect((await (await loginAs(h, 'off@x.fr'))('/api/users')).status).toBe(
      403,
    );
  });

  it('PUT /users/:id/diplomas : bureau-admin sur tout compte, officiel-admin sur son seul périmètre (404 sinon), sans révoquer les sessions', async () => {
    const h = harness();
    const official = await seed(h.repo, 'off@x.fr', ['officiel']);
    const outsider = await seed(h.repo, 'j@x.fr', []);
    await seed(h.repo, 'oa@x.fr', ['officiel-admin']);
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await loginAs(h, 'off@x.fr');
    const before = h.kv.size;

    const oa = await loginAs(h, 'oa@x.fr');
    const ok = await oa(
      `/api/users/${official}/diplomas`,
      json('PUT', {
        diplomas: [
          { code: 'SF1', obtainedAt: null },
          { code: 'AF1', obtainedAt: null },
        ],
      }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      diplomas: [
        { code: 'AF1', obtainedAt: null },
        { code: 'SF1', obtainedAt: null },
      ],
    });
    expect(
      (
        await oa(
          `/api/users/${outsider}/diplomas`,
          json('PUT', { diplomas: [{ code: 'AF1', obtainedAt: null }] }),
        )
      ).status,
    ).toBe(404);
    expect(
      (await oa(`/api/users/inconnu/diplomas`, json('PUT', { diplomas: [] })))
        .status,
    ).toBe(404);
    expect(
      (
        await oa(
          `/api/users/${official}/diplomas`,
          json('PUT', { diplomas: [{ code: 'BF9', obtainedAt: null }] }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await oa(
          `/api/users/${official}/diplomas`,
          json('PUT', { diplomas: 'AF1' }),
        )
      ).status,
    ).toBe(400);

    const admin = await loginAs(h, 'admin@x.fr');
    expect(
      (
        await admin(
          `/api/users/${outsider}/diplomas`,
          json('PUT', { diplomas: [{ code: 'UC_REGLE', obtainedAt: null }] }),
        )
      ).status,
    ).toBe(200);
    expect(
      (await (await target('/api/auth/me')).json()) as {
        user: { diplomas: string[] };
      },
    ).toMatchObject({ user: { diplomas: ['AF1', 'SF1'] } });
    // Two more logins (oa, admin): one `session:` key each (no index); no
    // revocation should have removed any entry.
    expect(h.kv.size).toBe(before + 2);
  });

  it('PUT /users/:id/diplomas enregistre les dates d’obtention et les renvoie ; 400 sur date future, code répété ou ancienne forme', async () => {
    const h = harness();
    const official = await seed(h.repo, 'off@x.fr', ['officiel']);
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');

    const ok = await admin(
      `/api/users/${official}/diplomas`,
      json('PUT', {
        diplomas: [
          { code: 'SF1', obtainedAt: null },
          { code: 'AF1', obtainedAt: '2023-03-14' },
        ],
      }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      diplomas: [
        { code: 'AF1', obtainedAt: '2023-03-14' },
        { code: 'SF1', obtainedAt: null },
      ],
    });
    expect(h.db.userDiplomas).toContainEqual({
      user_id: official,
      diploma: 'AF1',
      obtained_at: '2023-03-14',
    });
    expect(
      (
        await admin(
          `/api/users/${official}/diplomas`,
          json('PUT', {
            diplomas: [{ code: 'AF1', obtainedAt: '2999-01-01' }],
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await admin(
          `/api/users/${official}/diplomas`,
          json('PUT', { diplomas: ['AF1'] }),
        )
      ).status,
    ).toBe(400);
    const repeated = await admin(
      `/api/users/${official}/diplomas`,
      json('PUT', {
        diplomas: [
          { code: 'AF1', obtainedAt: '2024-01-01' },
          { code: 'AF1', obtainedAt: null },
        ],
      }),
    );
    expect(repeated.status).toBe(400);
    expect(
      ((await repeated.json()) as { error: { code: string } }).error.code,
    ).toBe('VALIDATION_ERROR');
    expect(h.db.userDiplomas).toContainEqual({
      user_id: official,
      diploma: 'AF1',
      obtained_at: '2023-03-14',
    });
  });

  it('PUT /users/:id accepte les nouveaux rôles et ignore un champ diplomas', async () => {
    const h = harness();
    const id = await seed(h.repo, 'x@x.fr', []);
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');
    const res = await admin(
      `/api/users/${id}`,
      json('PUT', {
        ...BASE,
        roles: ['officiel', 'officiel-admin'],
        diplomas: ['AF1'],
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      account: { roles: string[]; diplomas: string[] };
    };
    expect(body.account.roles).toEqual(['officiel', 'officiel-admin']);
    expect(body.account.diplomas).toEqual([]);
  });
});

describe('équipes jouées (DF-022)', () => {
  async function setup() {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', []);
    h.db.categories.push({
      id: 'c1',
      name: 'Séniors',
      created_at: '',
      updated_at: '',
    });
    for (const id of ['t1', 't2'])
      h.db.teams.push({
        id,
        category_id: 'c1',
        name: `Équipe ${id}`,
        created_at: '',
        updated_at: '',
      });
    const admin = await loginAs(h, 'admin@x.fr');
    return { h, target, admin };
  }
  const played = async (res: Response): Promise<string[]> =>
    ((await res.json()) as { account: { playedTeamIds: string[] } }).account
      .playedTeamIds;

  it('le bureau attribue joueur et deux équipes jouées, y compris à un compte sans accès', async () => {
    const { h, admin } = await setup();
    const id = await seedWithoutAccess(h, []);
    const res = await admin(
      `/api/users/${id}`,
      json('PUT', {
        ...BASE,
        roles: ['joueur'],
        playedTeamIds: ['t1', 't2'],
      }),
    );
    expect(res.status).toBe(200);
    expect((await played(res)).sort()).toEqual(['t1', 't2']);
  });

  it('sans playedTeamIds dans le corps, les équipes jouées sont gardées', async () => {
    const { target, admin } = await setup();
    await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, roles: ['joueur'], playedTeamIds: ['t1'] }),
    );
    const res = await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, roles: ['joueur'] }),
    );
    expect(res.status).toBe(200);
    expect(await played(res)).toEqual(['t1']);
  });

  it('sans le rôle joueur, les équipes jouées sont vidées', async () => {
    const { target, admin } = await setup();
    await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, roles: ['joueur'], playedTeamIds: ['t1'] }),
    );
    const res = await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, roles: ['coach'], playedTeamIds: ['t1'] }),
    );
    expect(res.status).toBe(200);
    expect(await played(res)).toEqual([]);
  });

  it('une équipe jouée inconnue est refusée', async () => {
    const { target, admin } = await setup();
    const res = await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, roles: ['joueur'], playedTeamIds: ['nope'] }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});

async function seedWithoutAccess(
  h: ReturnType<typeof harness>,
  roles: Role[],
): Promise<string> {
  const id = await seed(h.repo, 'noaccess@x.fr', roles);
  const row = h.db.users.find((r) => r.id === id);
  if (!row) throw new Error('row not found');
  row.email = null;
  row.password_hash = null;
  row.password_salt = null;
  row.password_iterations = null;
  return id;
}

describe('comptes sans accès (DF-021)', () => {
  it('GET /users sert email null pour un compte sans accès', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const id = await seedWithoutAccess(h, []);
    const admin = await loginAs(h, 'admin@x.fr');
    const res = await admin('/api/users');
    const body = (await res.json()) as {
      accounts: { id: string; email: string | null }[];
    };
    expect(body.accounts.find((a) => a.id === id)?.email).toBeNull();
  });

  it('un bureau-admin sans accès ne protège pas le dernier admin', async () => {
    const h = harness();
    const caller = await seed(h.repo, 'caller@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 'target@x.fr', ['bureau-admin']);
    await seedWithoutAccess(h, ['bureau-admin']);
    const cli = await loginAs(h, 'caller@x.fr');
    // the caller's session still carries the role, the database no longer does
    await h.repo.updateAccount(caller, {
      ...BASE,
      playedTeamIds: [],
      roles: [],
    });

    const demote = await cli(
      `/api/users/${target}`,
      json('PUT', { ...BASE, roles: [] }),
    );
    expect(demote.status).toBe(409);
    await expect(demote.json()).resolves.toEqual({
      error: { code: 'LAST_ADMIN_FORBIDDEN', message: expect.any(String) },
    });
    const del = await cli(`/api/users/${target}`, { method: 'DELETE' });
    expect(del.status).toBe(409);
  });

  it('supprimer un bureau-admin sans accès reste permis', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const id = await seedWithoutAccess(h, ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');
    expect((await admin(`/api/users/${id}`, { method: 'DELETE' })).status).toBe(
      204,
    );
  });

  it('POST password-reset-link sur un compte sans accès', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const id = await seedWithoutAccess(h, []);
    const admin = await loginAs(h, 'admin@x.fr');
    const res = await admin(`/api/users/${id}/password-reset-link`, {
      method: 'POST',
    });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'ACCOUNT_WITHOUT_ACCESS', message: expect.any(String) },
    });
    expect(h.db.passwordResetLinks).toHaveLength(0);
  });
});

describe('DELETE /users/:id', () => {
  it('supprime le compte, ses liaisons et révoque ses sessions (204)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', ['officiel']);
    const targetClient = await loginAs(h, 't@x.fr');
    expect((await targetClient('/api/auth/me')).status).toBe(200);
    const admin = await loginAs(h, 'admin@x.fr');
    expect(
      (await admin(`/api/users/${target}`, { method: 'DELETE' })).status,
    ).toBe(204);
    expect(await h.repo.findById(target)).toBeNull();
    expect(h.db.userRoles.filter((r) => r.user_id === target)).toHaveLength(0);
    expect((await targetClient('/api/auth/me')).status).toBe(401);
  });

  it('403 sur son propre compte, 409 sur le dernier admin, 404 inconnu', async () => {
    const h = harness();
    const me = await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');
    expect((await admin(`/api/users/${me}`, { method: 'DELETE' })).status).toBe(
      403,
    );
    const other = await seed(h.repo, 'other@x.fr', ['bureau-admin']);
    await h.repo.updateAccount(me, { ...BASE, playedTeamIds: [], roles: [] });
    const res = await admin(`/api/users/${other}`, { method: 'DELETE' });
    expect(res.status).toBe(409);
    expect((await admin('/api/users/ghost', { method: 'DELETE' })).status).toBe(
      404,
    );
  });
});

describe('POST /users/:id/password-reset-link (DF-020)', () => {
  const create = (cli: Awaited<ReturnType<typeof loginAs>>, id: string) =>
    cli(`/api/users/${id}/password-reset-link`, { method: 'POST' });
  const check = (cli: Awaited<ReturnType<typeof loginAs>>, token: string) =>
    cli('/api/auth/password-reset/check', json('POST', { token }));

  afterEach(() => {
    vi.useRealTimers();
  });

  it('bureau-admin : 201, jeton de 43 caractères, expiration à +24 h, no-store, jeton accepté', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');
    const now = new Date('2026-11-14T10:00:00.000Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);

    const res = await create(admin, member);

    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as { token: string; expiresAt: string };
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.expiresAt).toBe(
      new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    );
    const checked = await check(admin, body.token);
    expect(checked.status).toBe(200);
    expect(await checked.json()).toEqual({ email: 'membre@x.fr' });
  });

  it('la base ne contient pas le jeton en clair', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');

    const { token } = (await (await create(admin, member)).json()) as {
      token: string;
    };

    expect(h.db.passwordResetLinks).toHaveLength(1);
    expect(h.db.passwordResetLinks[0].token_hash).not.toBe(token);
    expect(JSON.stringify(h.db.passwordResetLinks)).not.toContain(token);
  });

  it('la base ne garde aucune trace du bureau-admin qui a créé le lien', async () => {
    const h = harness();
    const adminId = await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');

    await create(admin, member);

    expect(h.db.passwordResetLinks).toHaveLength(1);
    expect(Object.keys(h.db.passwordResetLinks[0]).sort()).toEqual([
      'created_at',
      'expires_at',
      'token_hash',
      'user_id',
    ]);
    expect(JSON.stringify(h.db.passwordResetLinks)).not.toContain(adminId);
  });

  it('un second lien pour le même compte invalide le premier', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');
    const first = (await (await create(admin, member)).json()) as {
      token: string;
    };
    const second = (await (await create(admin, member)).json()) as {
      token: string;
    };

    const stale = await check(admin, first.token);

    expect(stale.status).toBe(400);
    expect(await stale.json()).toMatchObject({
      error: { code: 'RESET_LINK_INVALID' },
    });
    expect((await check(admin, second.token)).status).toBe(200);
  });

  it('la création efface la demande en attente du compte', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const resets = new PasswordResetRepository(h.db as unknown as D1Database);
    await resets.recordRequest('membre@x.fr', new Date().toISOString());
    const admin = await loginAs(h, 'admin@x.fr');

    await create(admin, member);

    expect(h.db.passwordResetRequests).toHaveLength(0);
  });

  it('id inconnu : 404 USER_NOT_FOUND', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');

    const res = await create(admin, 'inconnu');

    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({
      error: { code: 'USER_NOT_FOUND' },
    });
    expect(h.db.passwordResetLinks).toHaveLength(0);
  });

  it('401 sans session', async () => {
    const h = harness();
    const member = await seed(h.repo, 'membre@x.fr', []);

    const res = await create(h.client(), member);

    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(h.db.passwordResetLinks).toHaveLength(0);
  });

  it.each([['coach'], ['officiel'], ['officiel-admin']] as const)(
    '403 pour le seul rôle %s',
    async (role) => {
      const h = harness();
      await seed(h.repo, 'autre@x.fr', [role]);
      const member = await seed(h.repo, 'membre@x.fr', []);

      const res = await create(await loginAs(h, 'autre@x.fr'), member);

      expect(res.status).toBe(403);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(h.db.passwordResetLinks).toHaveLength(0);
    },
  );

  it('un bureau-admin peut créer un lien pour son propre compte', async () => {
    const h = harness();
    const id = await seed(h.repo, 'admin@x.fr', ['bureau-admin']);

    const res = await create(await loginAs(h, 'admin@x.fr'), id);

    expect(res.status).toBe(201);
  });

  it('un bureau-admin peut créer un lien pour un autre bureau-admin', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const other = await seed(h.repo, 'autre-admin@x.fr', ['bureau-admin']);

    const res = await create(await loginAs(h, 'admin@x.fr'), other);

    expect(res.status).toBe(201);
  });
});

describe('DELETE /users/:id/password-reset-request (DF-020)', () => {
  const dismiss = (cli: Awaited<ReturnType<typeof loginAs>>, id: string) =>
    cli(`/api/users/${id}/password-reset-request`, { method: 'DELETE' });
  const resetsOf = (h: ReturnType<typeof harness>) =>
    new PasswordResetRepository(h.db as unknown as D1Database);

  async function withRequestAndLink(h: ReturnType<typeof harness>) {
    const member = await seed(h.repo, 'membre@x.fr', []);
    const now = new Date();
    await resetsOf(h).createLink({
      userId: member,
      tokenHash: 'hash-membre',
      now: now.toISOString(),
      expiresAt: new Date(now.getTime() + 60_000).toISOString(),
    });
    await resetsOf(h).recordRequest('membre@x.fr', now.toISOString());
    return member;
  }

  it('bureau-admin : 204 no-store, la demande disparaît, le lien reste', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await withRequestAndLink(h);

    const res = await dismiss(await loginAs(h, 'admin@x.fr'), member);

    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(h.db.passwordResetRequests).toHaveLength(0);
    expect(h.db.passwordResetLinks.map((r) => r.token_hash)).toEqual([
      'hash-membre',
    ]);
  });

  it('compte sans demande en attente : 204 no-store (idempotent)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');

    const res = await dismiss(admin, member);

    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await dismiss(admin, member)).status).toBe(204);
  });

  it('id inconnu : 404 USER_NOT_FOUND, no-store', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);

    const res = await dismiss(await loginAs(h, 'admin@x.fr'), 'inconnu');

    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({
      error: { code: 'USER_NOT_FOUND' },
    });
  });

  it('401 sans session, no-store, la demande reste', async () => {
    const h = harness();
    const member = await withRequestAndLink(h);

    const res = await dismiss(h.client(), member);

    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(h.db.passwordResetRequests).toHaveLength(1);
  });

  it.each([['coach'], ['officiel'], ['officiel-admin']] as const)(
    '403 pour le seul rôle %s, no-store, la demande reste',
    async (role) => {
      const h = harness();
      await seed(h.repo, 'autre@x.fr', [role]);
      const member = await withRequestAndLink(h);

      const res = await dismiss(await loginAs(h, 'autre@x.fr'), member);

      expect(res.status).toBe(403);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(h.db.passwordResetRequests).toHaveLength(1);
    },
  );
});

describe('état de réinitialisation dans la liste des comptes (DF-020)', () => {
  interface Listed {
    email: string;
    passwordResetRequestedAt: string | null;
    passwordResetLinkExpiresAt: string | null;
  }
  const listed = async (h: ReturnType<typeof harness>): Promise<Listed[]> => {
    const res = await (await loginAs(h, 'admin@x.fr'))('/api/users');
    return ((await res.json()) as { accounts: Listed[] }).accounts;
  };
  const stateOf = (accounts: Listed[], email: string): Listed => {
    const found = accounts.find((a) => a.email === email);
    if (!found) throw new Error('missing account');
    return found;
  };
  const resetsOf = (h: ReturnType<typeof harness>) =>
    new PasswordResetRepository(h.db as unknown as D1Database);
  const link = (
    h: ReturnType<typeof harness>,
    userId: string,
    now: Date,
    ttl: number,
  ) =>
    resetsOf(h).createLink({
      userId,
      tokenHash: `hash-${userId}`,
      now: now.toISOString(),
      expiresAt: new Date(now.getTime() + ttl).toISOString(),
    });

  it('compte avec demande : passwordResetRequestedAt renseigné', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    await seed(h.repo, 'membre@x.fr', []);
    await resetsOf(h).recordRequest('membre@x.fr', '2026-11-14T09:00:00.000Z');

    const state = stateOf(await listed(h), 'membre@x.fr');

    expect(state.passwordResetRequestedAt).toBe('2026-11-14T09:00:00.000Z');
    expect(state.passwordResetLinkExpiresAt).toBeNull();
  });

  it('compte avec lien valable : passwordResetLinkExpiresAt renseigné', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const now = new Date();
    await link(h, member, now, 60_000);

    const state = stateOf(await listed(h), 'membre@x.fr');

    expect(state.passwordResetLinkExpiresAt).toBe(
      new Date(now.getTime() + 60_000).toISOString(),
    );
    expect(state.passwordResetRequestedAt).toBeNull();
  });

  it('compte avec lien expiré : les deux champs à null', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    await link(h, member, new Date(Date.now() - 120_000), 60_000);

    const state = stateOf(await listed(h), 'membre@x.fr');

    expect(state.passwordResetLinkExpiresAt).toBeNull();
    expect(state.passwordResetRequestedAt).toBeNull();
  });

  it('compte sans rien : les deux champs à null', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);

    const state = stateOf(await listed(h), 'admin@x.fr');

    expect(state.passwordResetRequestedAt).toBeNull();
    expect(state.passwordResetLinkExpiresAt).toBeNull();
  });

  it('demande postérieure à la création d’un lien : les deux champs renseignés', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    await link(h, member, new Date(), 60_000);
    await resetsOf(h).recordRequest('membre@x.fr', new Date().toISOString());

    const state = stateOf(await listed(h), 'membre@x.fr');

    expect(state.passwordResetRequestedAt).not.toBeNull();
    expect(state.passwordResetLinkExpiresAt).not.toBeNull();
  });

  it('PUT /users/:id rend l’état de réinitialisation à jour dans account', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    await resetsOf(h).recordRequest('membre@x.fr', '2026-11-14T09:00:00.000Z');
    const admin = await loginAs(h, 'admin@x.fr');

    const res = await admin(`/api/users/${member}`, json('PUT', BASE));

    const { account } = (await res.json()) as { account: Listed };
    expect(account.passwordResetRequestedAt).toBe('2026-11-14T09:00:00.000Z');
    expect(account.passwordResetLinkExpiresAt).toBeNull();
  });

  it('PUT /users/:id ne lit que l’état du compte modifié (stateFor, pas states)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const member = await seed(h.repo, 'membre@x.fr', []);
    const now = new Date();
    await link(h, member, now, 60_000);
    const admin = await loginAs(h, 'admin@x.fr');
    const states = vi.spyOn(PasswordResetRepository.prototype, 'states');
    const stateFor = vi.spyOn(PasswordResetRepository.prototype, 'stateFor');

    try {
      const res = await admin(`/api/users/${member}`, json('PUT', BASE));

      const { account } = (await res.json()) as { account: Listed };
      expect(account.passwordResetLinkExpiresAt).toBe(
        new Date(now.getTime() + 60_000).toISOString(),
      );
      expect(stateFor).toHaveBeenCalledWith(member, expect.any(String));
      expect(states).not.toHaveBeenCalled();
    } finally {
      states.mockRestore();
      stateFor.mockRestore();
    }
  });
});

describe('liens familiaux côté bureau', () => {
  async function admin(h: ReturnType<typeof harness>) {
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    return loginAs(h, 'admin@x.fr');
  }

  it('GET /users porte les liens effectifs des deux côtés', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(h.db, {
      id: 'kid',
      birthDate: yearsAgo(10),
      email: null,
    });
    await seedAccount(h.db, { id: 'adult', birthDate: yearsAgo(30) });
    seedLink(h.db, 'kid', 'parent');
    seedLink(h.db, 'adult', 'parent');
    const res = await cli('/api/users');
    const { accounts } = (await res.json()) as { accounts: AccountDto[] };
    const by = (id: string) => accounts.find((a) => a.id === id);
    expect(by('kid')?.parentIds).toEqual(['parent']);
    expect(by('parent')?.childIds).toEqual(['kid']);
    expect(by('adult')?.parentIds).toEqual([]);
  });

  it('retirer « Parent » laisse les liens en place (DF-021)', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, {
      id: 'parent',
      birthDate: yearsAgo(40),
      roles: ['parent'],
    });
    await seedAccount(h.db, {
      id: 'kid',
      birthDate: yearsAgo(10),
      email: null,
    });
    seedLink(h.db, 'kid', 'parent');

    const res = await cli('/api/users/parent', json('PUT', BASE));

    expect(res.status).toBe(200);
    const { account } = (await res.json()) as { account: AccountDto };
    expect(account.roles).toEqual([]);
    expect(account.childIds).toEqual(['kid']);
    expect(h.db.userParents).toHaveLength(1);
  });

  describe('coordonnées (DF-024)', () => {
    const phoneOf = (
      h: ReturnType<typeof harness>,
      id: string,
      phone: string,
    ) => {
      const row = h.db.users.find((u) => u.id === id);
      if (row) row.phone = phone;
    };

    it('GET /users porte les coordonnées, un mineur sans saisie a son parent en contact effectif', async () => {
      const h = harness();
      const cli = await admin(h);
      await seedAccount(h.db, {
        id: 'parent',
        firstName: 'Anne',
        lastName: 'Dupont',
        birthDate: yearsAgo(40),
      });
      await seedAccount(h.db, {
        id: 'kid',
        birthDate: yearsAgo(10),
        email: null,
      });
      phoneOf(h, 'parent', '0612345678');
      seedLink(h.db, 'kid', 'parent');

      const res = await cli('/api/users');

      const { accounts } = (await res.json()) as { accounts: AccountDto[] };
      const by = (id: string) => accounts.find((a) => a.id === id);
      expect(by('parent')?.contactDetails.phone).toBe('0612345678');
      expect(by('kid')?.contactDetails.emergencyContacts).toEqual([
        { name: 'Anne Dupont', phone: '0612345678', parentId: 'parent' },
      ]);
    });

    it('GET /users et PUT /users/:id ne mettent rien en cache', async () => {
      const h = harness();
      const cli = await admin(h);
      await seedAccount(h.db, { id: 'target', birthDate: yearsAgo(30) });

      const list = await cli('/api/users');
      const update = await cli('/api/users/target', json('PUT', BASE));

      expect(update.status).toBe(200);
      expect(list.headers.get('cache-control')).toBe('no-store');
      expect(update.headers.get('cache-control')).toBe('no-store');
    });

    it('le nombre de requêtes de GET /users ne dépend pas du nombre de comptes', async () => {
      const h = harness();
      const cli = await admin(h);
      await seedAccount(h.db, { id: 'parent', birthDate: yearsAgo(40) });
      await cli('/api/users');
      const prepare = vi.spyOn(h.db, 'prepare');
      await cli('/api/users');
      const before = prepare.mock.calls.length;
      for (let i = 0; i < 5; i++) {
        await seedAccount(h.db, {
          id: `kid${i}`,
          birthDate: yearsAgo(10),
          email: null,
        });
        seedLink(h.db, `kid${i}`, 'parent');
      }
      prepare.mockClear();
      await cli('/api/users');
      expect(prepare.mock.calls.length).toBe(before);
    });

    it('PUT /users/:id ignore un contactDetails du corps et répond avec les coordonnées enregistrées', async () => {
      const h = harness();
      const cli = await admin(h);
      await seedAccount(h.db, { id: 'target', birthDate: yearsAgo(30) });
      phoneOf(h, 'target', '0611111111');

      const res = await cli(
        '/api/users/target',
        json('PUT', {
          ...BASE,
          contactDetails: { phone: '0699999999' },
        }),
      );

      expect(res.status).toBe(200);
      const { account } = (await res.json()) as { account: AccountDto };
      expect(account.contactDetails.phone).toBe('0611111111');
      expect(h.db.users.find((u) => u.id === 'target')?.phone).toBe(
        '0611111111',
      );
    });
  });

  it('refuse de rendre mineur un compte qui a des enfants', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(h.db, {
      id: 'kid',
      birthDate: yearsAgo(10),
      email: null,
    });
    seedLink(h.db, 'kid', 'parent');
    const res = await cli(
      '/api/users/parent',
      json('PUT', { ...BASE, birthDate: yearsAgo(15) }),
    );
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'HAS_CHILDREN_FORBIDDEN', message: expect.any(String) },
    });
  });

  it('refuse de supprimer le seul parent d’un compte sans accès, en le nommant', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(h.db, {
      id: 'noacc',
      firstName: 'Lola',
      lastName: 'Martin',
      birthDate: yearsAgo(10),
      email: null,
    });
    await seedAccount(h.db, {
      id: 'withacc',
      firstName: 'Zoe',
      lastName: 'Durand',
      birthDate: yearsAgo(16),
    });
    seedLink(h.db, 'noacc', 'parent');
    seedLink(h.db, 'withacc', 'parent');
    const res = await cli('/api/users/parent', { method: 'DELETE' });
    expect(res.status).toBe(409);
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error).toEqual({
      code: 'SOLE_PARENT_FORBIDDEN',
      message:
        'Seul parent de Lola Martin (sans accès). Supprimez Lola ou reliez-lui un autre parent d’abord.',
    });
  });

  it('le refus du seul parent de plusieurs comptes les nomme tous', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, { id: 'parent', birthDate: yearsAgo(40) });
    for (const [id, firstName] of [
      ['hugo', 'Hugo'],
      ['lea', 'Léa'],
      ['nina', 'Nina'],
    ]) {
      await seedAccount(h.db, {
        id,
        firstName,
        lastName: 'Etcheverry',
        birthDate: yearsAgo(10),
        email: null,
      });
      seedLink(h.db, id, 'parent');
    }

    const res = await cli('/api/users/parent', { method: 'DELETE' });

    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toBe(
      'Seul parent de Nina Etcheverry, Léa Etcheverry et Hugo Etcheverry (sans accès). Supprimez ces comptes ou reliez-leur un autre parent d’abord.',
    );
  });

  it('le contrôle du seul parent tient sous le plafond D1 avec dix enfants sans accès', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, { id: 'parent', birthDate: yearsAgo(40) });
    for (let i = 0; i < 10; i++) {
      await seedAccount(h.db, {
        id: `kid${i}`,
        birthDate: yearsAgo(10),
        email: null,
      });
      seedLink(h.db, `kid${i}`, 'parent');
    }
    // D1 caps the queries of one invocation (50 on the free tier, DT-002).
    const prepare = vi.spyOn(h.db, 'prepare');

    const res = await cli('/api/users/parent', { method: 'DELETE' });

    expect(res.status).toBe(409);
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(50);
  });

  it('supprimer un parent d’enfants avec accès retire seulement ses liens', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(h.db, { id: 'withacc', birthDate: yearsAgo(16) });
    seedLink(h.db, 'withacc', 'parent');
    expect((await cli('/api/users/parent', { method: 'DELETE' })).status).toBe(
      204,
    );
    const { accounts } = (await (await cli('/api/users')).json()) as {
      accounts: AccountDto[];
    };
    const kid = accounts.find((a) => a.id === 'withacc');
    expect(kid?.parentIds).toEqual([]);
  });

  it('le bureau supprime un compte sans accès', async () => {
    const h = harness();
    const cli = await admin(h);
    await seedAccount(h.db, {
      id: 'kid',
      birthDate: yearsAgo(10),
      email: null,
    });
    expect((await cli('/api/users/kid', { method: 'DELETE' })).status).toBe(
      204,
    );
  });
});
