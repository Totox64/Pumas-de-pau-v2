import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import type { Role } from '@pumas/shared-contracts';

/**
 * Integration tests of the reference data through `app.request()` (DT-016).
 *
 * Covers: `bureau-admin` CRUD of categories and teams, authorization by
 * independent roles on every surface (DT-006, no hierarchy) and the public
 * surface (`GET /api/public/teams`), which exposes no named individual.
 */
function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const env = {
    DB: db,
    SESSIONS: new FakeKVNamespace(),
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

  return { app, env, client, repo: new UserRepository(env.DB), db };
}

function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function seed(
  repo: UserRepository,
  email: string,
  roles: Role[],
): Promise<string> {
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
  return created.id;
}

/** Opens a session for a given role and returns an authenticated client. */
async function loginAs(h: ReturnType<typeof harness>, email: string) {
  const cli = h.client();
  await cli(
    '/api/auth/login',
    json('POST', { email, password: 'password123' }),
  );
  return cli;
}

describe('Référentiel — autorisation par rôles indépendants (DT-006)', () => {
  it('refuse (401) un anonyme sur les endpoints de gestion', async () => {
    const h = harness();
    const anon = h.client();
    expect((await anon('/api/categories')).status).toBe(401);
    expect((await anon('/api/teams')).status).toBe(401);
  });

  it('refuse (403) un coach sans bureau-admin sur les endpoints réservés bureau-admin', async () => {
    const h = harness();
    await seed(h.repo, 'coach@example.com', ['coach']);
    const coach = await loginAs(h, 'coach@example.com');
    expect((await coach('/api/categories')).status).toBe(403);
    expect(
      (await coach('/api/categories', json('POST', { name: 'X' }))).status,
    ).toBe(403);
  });

  it('autorise (200/201) le bureau-admin', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    expect((await admin('/api/categories')).status).toBe(200);
    expect(
      (await admin('/api/categories', json('POST', { name: 'Séniors' })))
        .status,
    ).toBe(201);
  });
});

describe('Référentiel — CRUD & rattachement (US-002)', () => {
  it('déroule catégorie → équipe (CA1)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');

    const catRes = await admin(
      '/api/categories',
      json('POST', { name: 'Séniors' }),
    );
    expect(catRes.status).toBe(201);
    const cat = (await catRes.json()) as { category: { id: string } };
    const teamRes = await admin(
      '/api/teams',
      json('POST', { categoryId: cat.category.id, name: 'Équipe 1' }),
    );
    expect(teamRes.status).toBe(201);
    const team = (await teamRes.json()) as { team: { categoryId: string } };
    expect(team.team.categoryId).toBe(cat.category.id);
  });

  it('rejette la création d’équipe sur catégorie inexistante (404 NOT_FOUND)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const res = await admin(
      '/api/teams',
      json('POST', { categoryId: 'ghost', name: 'X' }),
    );
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) },
    });
  });

  it('empêche la suppression d’une catégorie encore référencée (409 CONFLICT)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Séniors' }))
    ).json()) as { category: { id: string } };
    await admin(
      '/api/teams',
      json('POST', { categoryId: cat.category.id, name: 'Équipe 1' }),
    );
    const res = await admin(`/api/categories/${cat.category.id}`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: {
        code: 'CONFLICT',
        message: 'Catégorie encore rattachée à des équipes.',
      },
    });
  });

  it('refuse (409) la suppression d’une équipe rattachée à un compte', async () => {
    const h = harness();
    const adminId = await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Séniors' }))
    ).json()) as { category: { id: string } };
    const team = (await (
      await admin(
        '/api/teams',
        json('POST', { categoryId: cat.category.id, name: 'Séniors M' }),
      )
    ).json()) as { team: { id: string } };
    await h.repo.updateAccount(adminId, {
      firstName: 'T',
      lastName: 'Test',
      birthDate: '1990-01-01',
      licenceNumber: null,
      teamIds: [team.team.id],
      playedTeamIds: [],
      roles: ['bureau-admin'],
    });
    expect(
      (await admin(`/api/teams/${team.team.id}`, { method: 'DELETE' })).status,
    ).toBe(409);
    expect(
      (await admin(`/api/categories/${cat.category.id}`, { method: 'DELETE' }))
        .status,
    ).toBe(409);
  });

  it('une équipe jouée n’est pas supprimable', async () => {
    const h = harness();
    const adminId = await seed(h.repo, 'admin@example.com', [
      'bureau-admin',
      'joueur',
    ]);
    const admin = await loginAs(h, 'admin@example.com');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Séniors' }))
    ).json()) as { category: { id: string } };
    const team = (await (
      await admin(
        '/api/teams',
        json('POST', { categoryId: cat.category.id, name: 'Séniors M' }),
      )
    ).json()) as { team: { id: string } };
    await h.repo.updateAccount(adminId, {
      firstName: 'T',
      lastName: 'Test',
      birthDate: '1990-01-01',
      licenceNumber: null,
      teamIds: [],
      playedTeamIds: [team.team.id],
      roles: ['bureau-admin', 'joueur'],
    });
    const res = await admin(`/api/teams/${team.team.id}`, { method: 'DELETE' });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: {
        code: 'CONFLICT',
        message: 'Équipe référencée par des comptes.',
      },
    });
  });

  it('refuse (409 TEAM_HAS_EVENTS) la suppression d’une équipe qui porte des événements', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Séniors' }))
    ).json()) as { category: { id: string } };
    const team = (await (
      await admin(
        '/api/teams',
        json('POST', { categoryId: cat.category.id, name: 'Séniors M' }),
      )
    ).json()) as { team: { id: string } };
    h.db.events.push({
      id: 'e1',
      team_id: team.team.id,
      type: 'match',
      title: null,
      starts_at: '2026-09-26T13:00',
      ends_at: '2026-09-26T15:00',
      meeting_at: null,
      location: null,
      notes: null,
      is_private: 0,
      series_id: null,
      created_at: '',
      updated_at: '',
    });
    const res = await admin(`/api/teams/${team.team.id}`, { method: 'DELETE' });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'TEAM_HAS_EVENTS', message: expect.any(String) },
    });
    h.db.events.length = 0;
    expect(
      (await admin(`/api/teams/${team.team.id}`, { method: 'DELETE' })).status,
    ).toBe(204);
  });
});

describe('Surface publique — GET /api/public/teams (US-010, DT-006)', () => {
  it('liste les équipes SANS authentification, sans officialDefaults', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Jeunes' }))
    ).json()) as { category: { id: string } };
    await admin(
      '/api/teams',
      json('POST', {
        categoryId: cat.category.id,
        name: 'U18',
        officialDefaults: {
          arbitre: { count: 2, minLevel: 1 },
          scoreur: { count: 1, minLevel: 1 },
        },
      }),
    );
    const res = await h.client()('/api/public/teams');
    expect(res.status).toBe(200);
    const { teams } = (await res.json()) as {
      teams: Record<string, unknown>[];
    };
    expect(teams).toHaveLength(1);
    expect(teams[0]).toMatchObject({ name: 'U18' });
    expect(teams[0]).not.toHaveProperty('officialDefaults');
  });

  it('GET /players et GET /public/teams/:id/effectif n’existent plus (404)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Jeunes' }))
    ).json()) as { category: { id: string } };
    const team = (await (
      await admin(
        '/api/teams',
        json('POST', { categoryId: cat.category.id, name: 'U18' }),
      )
    ).json()) as { team: { id: string } };
    const anon = h.client();
    const effectif = `/api/public/teams/${team.team.id}/effectif`;
    expect((await anon('/api/players')).status).toBe(404);
    expect((await anon(effectif)).status).toBe(404);
    expect((await admin('/api/players')).status).toBe(404);
    expect((await admin(effectif)).status).toBe(404);
  });
});

describe('Équipes — officiels par défaut', () => {
  const REQ = {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  };

  it('POST/PUT /teams portent officialDefaults ; null supprime ; besoin invalide → 400', async () => {
    const h = harness();
    await seed(h.repo, 'admin@x.fr', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@x.fr');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Jeunes' }))
    ).json()) as { category: { id: string } };
    const created = await admin(
      '/api/teams',
      json('POST', {
        categoryId: cat.category.id,
        name: 'U13',
        officialDefaults: REQ,
      }),
    );
    expect(created.status).toBe(201);
    const team = (
      (await created.json()) as {
        team: { id: string; officialDefaults: unknown };
      }
    ).team;
    expect(team.officialDefaults).toEqual(REQ);
    expect(
      (
        await admin(
          '/api/teams',
          json('POST', {
            categoryId: cat.category.id,
            name: 'X',
            officialDefaults: {
              arbitre: { count: 1, minLevel: null },
              scoreur: { count: 0, minLevel: null },
            },
          }),
        )
      ).status,
    ).toBe(400);
    const kept = await admin(
      `/api/teams/${team.id}`,
      json('PUT', { name: 'U13 A' }),
    );
    expect(
      ((await kept.json()) as { team: { officialDefaults: unknown } }).team
        .officialDefaults,
    ).toEqual(REQ);
    const cleared = await admin(
      `/api/teams/${team.id}`,
      json('PUT', { officialDefaults: null }),
    );
    expect(
      ((await cleared.json()) as { team: { officialDefaults: unknown } }).team
        .officialDefaults,
    ).toBeNull();
    const list = (await (await admin('/api/teams')).json()) as {
      teams: { officialDefaults: unknown }[];
    };
    expect(list.teams[0].officialDefaults).toBeNull();
  });
});
