import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import type { Role } from '@pumas/shared-contracts';

/**
 * Integration tests of the reference data (US002-BACK) through `app.request()`
 * (DT-016).
 *
 * Covers: `bureau-admin` CRUD, **authorisation by independent roles** on every
 * surface (DT-006, no hierarchy), assignment without re-entry (CA2), and above
 * all the **GDPR projection** (`GET /api/public/...` — US-010): no player leaks
 * **anything** in public, a `coach` role sees everything.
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
    categoryId: null,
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
    expect((await anon('/api/players')).status).toBe(401);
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
  it('déroule catégorie → équipe → joueur → rattachement → effectif (CA1/CA2)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    await seed(h.repo, 'coach@example.com', ['coach']);
    const admin = await loginAs(h, 'admin@example.com');

    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Séniors' }))
    ).json()) as { category: { id: string } };
    const team = (await (
      await admin(
        '/api/teams',
        json('POST', { categoryId: cat.category.id, name: 'Équipe 1' }),
      )
    ).json()) as { team: { id: string } };
    const player = (await (
      await admin(
        '/api/players',
        json('POST', {
          firstName: 'Sam',
          lastName: 'Durand',
          birthDate: '2000-01-01',
        }),
      )
    ).json()) as { player: { id: string; teamId: string | null } };
    expect(player.player.teamId).toBeNull();

    // Assignment without re-entry elsewhere (CA2).
    const assigned = await admin(
      `/api/players/${player.player.id}/team`,
      json('PUT', { teamId: team.team.id }),
    );
    expect(assigned.status).toBe(200);

    // The team roster reflects the assignment (coach view).
    const coach = await loginAs(h, 'coach@example.com');
    const roster = (await (
      await coach(`/api/teams/${team.team.id}/effectif`)
    ).json()) as { players: { id: string }[] };
    expect(roster.players.map((p) => p.id)).toEqual([player.player.id]);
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

  it('valide le corps de création de joueur (400 VALIDATION_ERROR)', async () => {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const res = await admin(
      '/api/players',
      json('POST', { firstName: 'Sam', lastName: 'Durand', birthDate: 'nope' }),
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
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
      categoryId: cat.category.id,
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
      categoryId: null,
      teamIds: [],
      playedTeamIds: [team.team.id],
      roles: ['bureau-admin', 'joueur'],
    });
    expect(
      (await admin(`/api/teams/${team.team.id}`, { method: 'DELETE' })).status,
    ).toBe(409);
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

describe('Projection RGPD mineurs — GET /api/public/... (US-010, DT-006)', () => {
  /** Seeds a team holding a minor AND an adult. */
  async function seedTeamWithMinorAndAdult(h: ReturnType<typeof harness>) {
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
    const minor = (await (
      await admin(
        '/api/players',
        json('POST', {
          firstName: 'Lea',
          lastName: 'Mineure',
          birthDate: '2015-01-01',
          teamId: team.team.id,
        }),
      )
    ).json()) as { player: { id: string } };
    const adult = (await (
      await admin(
        '/api/players',
        json('POST', {
          firstName: 'Sam',
          lastName: 'Majeur',
          birthDate: '1990-01-01',
          teamId: team.team.id,
        }),
      )
    ).json()) as { player: { id: string } };
    return {
      admin,
      teamId: team.team.id,
      minorId: minor.player.id,
      adultId: adult.player.id,
    };
  }

  it('les endpoints publics sont accessibles SANS authentification', async () => {
    const h = harness();
    const { teamId } = await seedTeamWithMinorAndAdult(h);
    const anon = h.client();
    expect((await anon('/api/public/teams')).status).toBe(200);
    expect((await anon(`/api/public/teams/${teamId}/effectif`)).status).toBe(
      200,
    );
  });

  it('l’effectif public est un agrégat non-nominatif (équipe + compte), sans individus', async () => {
    const h = harness();
    const { teamId } = await seedTeamWithMinorAndAdult(h);
    const anon = h.client();
    const body = (await (
      await anon(`/api/public/teams/${teamId}/effectif`)
    ).json()) as Record<string, unknown>;
    expect(body).toMatchObject({ playerCount: 2 });
    expect(body['team']).toMatchObject({ name: 'U18' });
    // No array of individuals is exposed.
    expect(body).not.toHaveProperty('players');
  });

  it('INVARIANT non-fuite : aucune donnée nominative publique — mineur ET majeur (F-US002-4)', async () => {
    const h = harness();
    const { teamId, minorId, adultId } = await seedTeamWithMinorAndAdult(h);
    const anon = h.client();
    const raw = JSON.stringify(
      await (await anon(`/api/public/teams/${teamId}/effectif`)).json(),
    );
    // The minor leaks nothing...
    expect(raw).not.toContain('Lea');
    expect(raw).not.toContain('Mineure');
    expect(raw).not.toContain('2015-01-01');
    expect(raw).not.toContain(minorId);
    // ...and neither does the ADULT (PO decision E5: no more named exposure).
    expect(raw).not.toContain('Sam');
    expect(raw).not.toContain('Majeur');
    expect(raw).not.toContain('1990-01-01');
    expect(raw).not.toContain(adultId);
  });

  it('un coach voit TOUT l’effectif, mineur inclus avec toutes ses données', async () => {
    const h = harness();
    const { teamId } = await seedTeamWithMinorAndAdult(h);
    await seed(h.repo, 'coach@example.com', ['coach']);
    const coach = await loginAs(h, 'coach@example.com');
    const body = (await (
      await coach(`/api/teams/${teamId}/effectif`)
    ).json()) as {
      players: { firstName: string; birthDate: string; isMinor: boolean }[];
    };
    expect(body.players).toHaveLength(2);
    const minor = body.players.find((p) => p.isMinor);
    expect(minor?.firstName).toBe('Lea');
    expect(minor?.birthDate).toBe('2015-01-01');
  });

  it('l’effectif complet (coach) refuse un compte sans rôle coach (403) et un anonyme (401)', async () => {
    const h = harness();
    const { teamId } = await seedTeamWithMinorAndAdult(h);
    await seed(h.repo, 'membre@example.com', ['officiel']);
    const member = await loginAs(h, 'membre@example.com');
    expect((await member(`/api/teams/${teamId}/effectif`)).status).toBe(403);
    const anon = h.client();
    expect((await anon(`/api/teams/${teamId}/effectif`)).status).toBe(401);
  });

  it('un bureau-admin SANS rôle coach reçoit 403 sur l’effectif nominatif (pas de hiérarchie)', async () => {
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
    expect((await admin(`/api/teams/${team.team.id}/effectif`)).status).toBe(
      403,
    );
  });
});

describe('Cas limites & validation durcie (Q1-Q3)', () => {
  /** Logged-in bureau-admin + 1 category/team + 1 unassigned player. */
  async function setup() {
    const h = harness();
    await seed(h.repo, 'admin@example.com', ['bureau-admin']);
    const admin = await loginAs(h, 'admin@example.com');
    const cat = (await (
      await admin('/api/categories', json('POST', { name: 'Séniors' }))
    ).json()) as { category: { id: string } };
    const team = (await (
      await admin(
        '/api/teams',
        json('POST', { categoryId: cat.category.id, name: 'Équipe 1' }),
      )
    ).json()) as { team: { id: string } };
    const player = (await (
      await admin(
        '/api/players',
        json('POST', {
          firstName: 'Sam',
          lastName: 'Durand',
          birthDate: '2000-01-01',
        }),
      )
    ).json()) as { player: { id: string } };
    return { h, admin, teamId: team.team.id, playerId: player.player.id };
  }

  // ── Q1: a primitive JSON body must not cause a 500 ──────────────────────────
  it('PUT /players/:id/team avec un corps JSON primitif → 400 (jamais 500)', async () => {
    const { admin, playerId } = await setup();
    for (const raw of ['42', '"x"', 'true']) {
      const res = await admin(`/api/players/${playerId}/team`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: raw,
      });
      expect(res.status).toBe(400);
    }
  });

  it('PUT /players/:id/team sans clé teamId → 400', async () => {
    const { admin, playerId } = await setup();
    const res = await admin(
      `/api/players/${playerId}/team`,
      json('PUT', { autre: 1 }),
    );
    expect(res.status).toBe(400);
  });

  // ── Q2: roster (empty / missing team) & assignment (missing / null) ─────────
  it('GET /teams/:id/effectif sur équipe inexistante → 404', async () => {
    const h = harness();
    await seed(h.repo, 'coach@example.com', ['coach']);
    const coach = await loginAs(h, 'coach@example.com');
    expect((await coach('/api/teams/ghost/effectif')).status).toBe(404);
  });

  it('GET /teams/:id/effectif d’une équipe vide → 200 avec players []', async () => {
    const { h, teamId } = await setup();
    await seed(h.repo, 'coach@example.com', ['coach']);
    const coach = await loginAs(h, 'coach@example.com');
    const res = await coach(`/api/teams/${teamId}/effectif`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { players: unknown[] };
    expect(body.players).toEqual([]);
  });

  it('PUT /players/:id/team vers équipe inexistante → 404', async () => {
    const { admin, playerId } = await setup();
    const res = await admin(
      `/api/players/${playerId}/team`,
      json('PUT', { teamId: 'ghost' }),
    );
    expect(res.status).toBe(404);
  });

  it('PUT /players/:id/team avec teamId null → 200 (détachement)', async () => {
    const { admin, playerId, teamId } = await setup();
    await admin(`/api/players/${playerId}/team`, json('PUT', { teamId }));
    const res = await admin(
      `/api/players/${playerId}/team`,
      json('PUT', { teamId: null }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { player: { teamId: string | null } };
    expect(body.player.teamId).toBeNull();
  });

  // ── Q3: hardened birth date validation ──────────────────────────────────────
  it('POST /players avec une date FUTURE → 400', async () => {
    const { admin } = await setup();
    const future = new Date(Date.now() + 365 * 24 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    const res = await admin(
      '/api/players',
      json('POST', { firstName: 'A', lastName: 'B', birthDate: future }),
    );
    expect(res.status).toBe(400);
  });

  it('POST /players avec une date calendaire impossible (2015-02-30) → 400', async () => {
    const { admin } = await setup();
    const res = await admin(
      '/api/players',
      json('POST', { firstName: 'A', lastName: 'B', birthDate: '2015-02-30' }),
    );
    expect(res.status).toBe(400);
  });

  it('POST /players avec un âge aberrant (an 0000) → 400', async () => {
    const { admin } = await setup();
    const res = await admin(
      '/api/players',
      json('POST', { firstName: 'A', lastName: 'B', birthDate: '0000-01-01' }),
    );
    expect(res.status).toBe(400);
  });

  it('POST /players avec une date de naissance plausible → 201', async () => {
    const { admin } = await setup();
    const res = await admin(
      '/api/players',
      json('POST', { firstName: 'A', lastName: 'B', birthDate: '2005-06-15' }),
    );
    expect(res.status).toBe(201);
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
