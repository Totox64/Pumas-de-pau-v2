import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import type { Role, UpdateAccountRequest } from '@pumas/shared-contracts';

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
  categoryId: null,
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
  await repo.updateAccount(u.id, { ...BASE, roles });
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
    expect(JSON.stringify(body)).not.toContain('password');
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
        categoryId: 'c1',
        teamIds: ['t1'],
        roles: ['coach', 'joueur'],
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      account: { roles: string[]; teamIds: string[]; licenceNumber: number };
    };
    expect(body.account.roles).toEqual(['coach', 'joueur']);
    expect(body.account.teamIds).toEqual(['t1']);
    expect(body.account.licenceNumber).toBe(98233);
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

  it('404 USER_NOT_FOUND et 404 NOT_FOUND (catégorie / équipe)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', []);
    const admin = await loginAs(h, 'admin@x.fr');
    expect((await admin('/api/users/ghost', json('PUT', BASE))).status).toBe(
      404,
    );
    const cat = await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, categoryId: 'nope' }),
    );
    await expect(cat.json()).resolves.toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) },
    });
    const team = await admin(
      `/api/users/${target}`,
      json('PUT', { ...BASE, teamIds: ['nope'] }),
    );
    expect(team.status).toBe(404);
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
    // garder son rôle en changeant autre chose reste permis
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
    // retirer other est permis : il reste admin@x.fr
    expect(
      (await admin(`/api/users/${other}`, json('PUT', { ...BASE, roles: [] })))
        .status,
    ).toBe(200);
    // maintenant admin@x.fr est le dernier ; un second admin tente de le rétrograder
    const secondId = await seed(h.repo, 'second@x.fr', ['bureau-admin']);
    const second = await loginAs(h, 'second@x.fr');
    await h.repo.updateAccount(secondId, { ...BASE, roles: [] }); // second n'est plus admin en base mais sa session l'est encore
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

    // changer autre chose que les rôles ne révoque pas la session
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

    // retirer/changer un rôle révoque immédiatement les sessions du compte
    const targetLoseRole = await loginAs(h, 't@x.fr');
    expect(
      (
        await admin(
          `/api/users/${target}`,
          json('PUT', { ...BASE, roles: ['joueur'] }),
        )
      ).status,
    ).toBe(200);
    expect((await targetLoseRole('/api/auth/me')).status).toBe(401);
  });
});

describe('DELETE /users/:id', () => {
  it('supprime le compte, ses liaisons et révoque ses sessions (204)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const target = await seed(h.repo, 't@x.fr', ['joueur']);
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
    await h.repo.updateAccount(me, { ...BASE, roles: [] });
    const res = await admin(`/api/users/${other}`, { method: 'DELETE' });
    expect(res.status).toBe(409);
    expect((await admin('/api/users/ghost', { method: 'DELETE' })).status).toBe(
      404,
    );
  });
});
