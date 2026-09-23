import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import { EventRepository } from '../evenements/events';
import { EVENT_TEXT_MAX } from '@pumas/shared-contracts';
import type { EventInput, Role } from '@pumas/shared-contracts';

export function harness() {
  const app = createApp();
  const db = new FakeD1Database();
  const kv = new FakeKVNamespace();
  const env = {
    DB: db,
    SESSIONS: kv,
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
  db.categories.push({
    id: 'c1',
    name: 'Jeunes',
    created_at: '',
    updated_at: '',
  });
  db.teams.push(
    {
      id: 't1',
      category_id: 'c1',
      name: 'U13',
      created_at: '',
      updated_at: '',
    },
    {
      id: 't2',
      category_id: 'c1',
      name: 'U15',
      created_at: '',
      updated_at: '',
    },
    {
      id: 't3',
      category_id: 'c1',
      name: 'Séniors M',
      created_at: '',
      updated_at: '',
    },
  );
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
  return {
    db,
    kv,
    client,
    users: new UserRepository(env.DB),
    events: new EventRepository(env.DB),
  };
}

export function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/** Crée un compte avec ses rôles et ses équipes rattachées, puis renvoie un client connecté. */
export async function loginAs(
  h: ReturnType<typeof harness>,
  email: string,
  roles: Role[],
  teamIds: string[] = [],
) {
  const u = await h.users.create({
    email,
    password: await hashPassword('password123'),
    firstName: 'A',
    lastName: 'B',
    birthDate: '1990-01-01',
  });
  await h.users.updateAccount(u.id, {
    firstName: 'A',
    lastName: 'B',
    birthDate: '1990-01-01',
    licenceNumber: null,
    categoryId: null,
    teamIds,
    roles,
  });
  const cli = h.client();
  await cli(
    '/api/auth/login',
    json('POST', { email, password: 'password123' }),
  );
  return cli;
}

export const INPUT: EventInput = {
  teamId: 't1',
  type: 'entrainement',
  title: null,
  startsAt: '2026-09-23T18:00',
  endsAt: '2026-09-23T19:30',
  meetingAt: null,
  location: null,
  notes: null,
};

async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe('/events — accès', () => {
  it('401 anonyme, 403 joueur seul et sans rôle, 200 coach seul et bureau-admin seul', async () => {
    const h = harness();
    expect((await h.client()('/api/events/teams')).status).toBe(401);
    expect(
      (await (await loginAs(h, 'j@x.fr', ['joueur']))('/api/events/teams'))
        .status,
    ).toBe(403);
    expect(
      (await (await loginAs(h, 'n@x.fr', []))('/api/events/teams')).status,
    ).toBe(403);
    expect(
      (await (await loginAs(h, 'c@x.fr', ['coach']))('/api/events/teams'))
        .status,
    ).toBe(200);
    expect(
      (
        await (
          await loginAs(h, 'a@x.fr', ['bureau-admin'])
        )('/api/events/teams')
      ).status,
    ).toBe(200);
  });
});

describe('GET /events/teams', () => {
  it('toutes les équipes pour un bureau-admin, triées par nom', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await body<{ teams: { id: string }[] }>(
      await admin('/api/events/teams'),
    );
    expect(res.teams.map((t) => t.id)).toEqual(['t3', 't1', 't2']);
  });

  it('seulement les équipes rattachées pour un coach ; vide sans rattachement', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    expect(
      (
        await body<{ teams: { id: string }[] }>(
          await coach('/api/events/teams'),
        )
      ).teams.map((t) => t.id),
    ).toEqual(['t2']);
    const alone = await loginAs(h, 'solo@x.fr', ['coach']);
    expect(await body(await alone('/api/events/teams'))).toEqual({ teams: [] });
  });
});

describe('GET /events', () => {
  async function seedEvents(h: ReturnType<typeof harness>) {
    const a = await h.events.create({
      ...INPUT,
      teamId: 't1',
      startsAt: '2026-09-05T15:00',
      endsAt: '2026-09-05T17:00',
      type: 'match',
    });
    const b = await h.events.create({
      ...INPUT,
      teamId: 't2',
      startsAt: '2026-09-09T18:00',
      endsAt: '2026-09-09T19:30',
    });
    const c = await h.events.create({
      ...INPUT,
      teamId: 't1',
      startsAt: '2026-10-03T15:00',
      endsAt: '2026-10-03T17:00',
    });
    return { a, b, c };
  }

  it('400 sans fenêtre, fenêtre invalide, from > to ou type inconnu', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    for (const q of [
      '',
      '?from=2026-09-01',
      '?from=2026-09-01&to=2026-09-31',
      '?from=2026-10-01&to=2026-09-01',
      '?from=2026-09-01&to=2026-09-30&type=tournoi',
    ]) {
      const res = await admin(`/api/events${q}`);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });
    }
  });

  it('400 VALIDATION_ERROR : plage au-delà de la borne d’amplitude, 200 exactement à la borne', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    // 2026-01-01 → 2027-02-04 = 400 jours inclusifs (EVENT_WINDOW_MAX_DAYS) ; +1 jour dépasse.
    expect(
      (await admin('/api/events?from=2026-01-01&to=2027-02-04')).status,
    ).toBe(200);
    const tooWide = await admin('/api/events?from=2026-01-01&to=2027-02-05');
    expect(tooWide.status).toBe(400);
    await expect(tooWide.json()).resolves.toEqual({
      error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
    });
  });

  it('bureau-admin : fenêtre inclusive, tri, filtres teamId et type', async () => {
    const h = harness();
    const { a, b } = await seedEvents(h);
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const all = await body<{ events: { id: string }[] }>(
      await admin('/api/events?from=2026-09-05&to=2026-09-30'),
    );
    expect(all.events.map((e) => e.id)).toEqual([a.id, b.id]);
    const t1 = await body<{ events: { id: string }[] }>(
      await admin('/api/events?from=2026-09-01&to=2026-09-30&teamId=t1'),
    );
    expect(t1.events.map((e) => e.id)).toEqual([a.id]);
    const trainings = await body<{ events: { id: string }[] }>(
      await admin(
        '/api/events?from=2026-09-01&to=2026-09-30&type=entrainement',
      ),
    );
    expect(trainings.events.map((e) => e.id)).toEqual([b.id]);
  });

  it('coach : lecture filtrée sur ses équipes, 403 TEAM_FORBIDDEN sur un teamId hors périmètre, vide sans équipe', async () => {
    const h = harness();
    const { b } = await seedEvents(h);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    const mine = await body<{ events: { id: string }[] }>(
      await coach('/api/events?from=2026-09-01&to=2026-09-30'),
    );
    expect(mine.events.map((e) => e.id)).toEqual([b.id]);
    const forbidden = await coach(
      '/api/events?from=2026-09-01&to=2026-09-30&teamId=t1',
    );
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({
      error: { code: 'TEAM_FORBIDDEN', message: expect.any(String) },
    });
    const alone = await loginAs(h, 'solo@x.fr', ['coach']);
    expect(
      await body(await alone('/api/events?from=2026-09-01&to=2026-09-30')),
    ).toEqual({ events: [] });
  });
});

describe('POST /events', () => {
  it('201 et normalise les chaînes vides en null', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await coach(
      '/api/events',
      json('POST', { ...INPUT, title: '  ', location: ' Stade ', notes: '' }),
    );
    expect(res.status).toBe(201);
    const { event } = await body<{
      event: {
        id: string;
        title: string | null;
        location: string | null;
        notes: string | null;
        type: string;
      };
    }>(res);
    expect(event).toMatchObject({
      title: null,
      location: 'Stade',
      notes: null,
      type: 'entrainement',
    });
    expect(await h.events.findById(event.id)).not.toBeNull();
  });

  it('400 VALIDATION_ERROR : type inconnu, date mal formée, fin ≤ début, rdv > début, teamId vide, corps absent', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    for (const bad of [
      { ...INPUT, type: 'tournoi' },
      { ...INPUT, startsAt: '2026-09-23 18:00' },
      { ...INPUT, endsAt: '2026-09-23T18:00' },
      { ...INPUT, meetingAt: '2026-09-23T18:30' },
      { ...INPUT, teamId: '' },
      { ...INPUT, title: 42 },
    ]) {
      const res = await admin('/api/events', json('POST', bad));
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });
    }
    expect((await admin('/api/events', { method: 'POST' })).status).toBe(400);
  });

  it('403 TEAM_FORBIDDEN hors périmètre (coach sans équipe inclus), 404 NOT_FOUND équipe inexistante', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    const forbidden = await coach(
      '/api/events',
      json('POST', { ...INPUT, teamId: 't1' }),
    );
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({
      error: { code: 'TEAM_FORBIDDEN', message: expect.any(String) },
    });
    const alone = await loginAs(h, 'solo@x.fr', ['coach']);
    expect((await alone('/api/events', json('POST', INPUT))).status).toBe(403);
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const missing = await admin(
      '/api/events',
      json('POST', { ...INPUT, teamId: 'ghost' }),
    );
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) },
    });
  });

  it('400 VALIDATION_ERROR : champ texte libre au-delà de la borne, 201 à la borne exacte', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    for (const bad of [
      { ...INPUT, title: 'x'.repeat(EVENT_TEXT_MAX.title + 1) },
      { ...INPUT, location: 'x'.repeat(EVENT_TEXT_MAX.location + 1) },
      { ...INPUT, notes: 'x'.repeat(EVENT_TEXT_MAX.notes + 1) },
    ]) {
      expect((await admin('/api/events', json('POST', bad))).status).toBe(400);
    }
    const atLimit = await admin(
      '/api/events',
      json('POST', { ...INPUT, notes: 'x'.repeat(EVENT_TEXT_MAX.notes) }),
    );
    expect(atLimit.status).toBe(201);
  });
});

describe('PUT /events/:id', () => {
  it('200 remplace tous les champs ; 404 EVENT_NOT_FOUND', async () => {
    const h = harness();
    const created = await h.events.create(INPUT);
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await admin(
      `/api/events/${created.id}`,
      json('PUT', {
        ...INPUT,
        type: 'match',
        title: 'Plateau',
        teamId: 't3',
        meetingAt: '2026-09-23T17:00',
      }),
    );
    expect(res.status).toBe(200);
    expect(
      (
        await body<{
          event: {
            type: string;
            title: string;
            teamId: string;
            meetingAt: string;
          };
        }>(res)
      ).event,
    ).toMatchObject({
      type: 'match',
      title: 'Plateau',
      teamId: 't3',
      meetingAt: '2026-09-23T17:00',
    });
    expect((await admin('/api/events/ghost', json('PUT', INPUT))).status).toBe(
      404,
    );
  });

  it('coach : 404 (comme inexistant) si l’événement est hors périmètre, 403 si l’équipe cible l’est, 200 sinon', async () => {
    const h = harness();
    const mine = await h.events.create({ ...INPUT, teamId: 't2' });
    const other = await h.events.create({ ...INPUT, teamId: 't1' });
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2', 't3']);
    // Événement hors périmètre : 404 EVENT_NOT_FOUND, identique à un id inexistant
    // (pas d'oracle d'existence). Vaut même avec un corps invalide (avant parsing).
    const outOfScope = await coach(
      `/api/events/${other.id}`,
      json('PUT', { ...INPUT, teamId: 't2' }),
    );
    expect(outOfScope.status).toBe(404);
    await expect(outOfScope.json()).resolves.toEqual({
      error: { code: 'EVENT_NOT_FOUND', message: expect.any(String) },
    });
    expect(
      (
        await coach(
          `/api/events/${other.id}`,
          json('PUT', { ...INPUT, endsAt: '2026-09-23T17:00' }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await coach(
          '/api/events/ghost',
          json('PUT', { ...INPUT, teamId: 't2' }),
        )
      ).status,
    ).toBe(404);
    expect((await h.events.findById(other.id))?.teamId).toBe('t1'); // inchangé
    // Événement dans le périmètre mais déplacé vers une équipe hors périmètre : 403.
    expect(
      (
        await coach(
          `/api/events/${mine.id}`,
          json('PUT', { ...INPUT, teamId: 't1' }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await coach(
          `/api/events/${mine.id}`,
          json('PUT', { ...INPUT, teamId: 't3' }),
        )
      ).status,
    ).toBe(200);
    expect((await h.events.findById(mine.id))?.teamId).toBe('t3');
  });

  it('400 sur règle temporelle violée, la ligne reste inchangée', async () => {
    const h = harness();
    const created = await h.events.create(INPUT);
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    expect(
      (
        await admin(
          `/api/events/${created.id}`,
          json('PUT', { ...INPUT, endsAt: '2026-09-23T17:00' }),
        )
      ).status,
    ).toBe(400);
    expect(await h.events.findById(created.id)).toEqual(created);
  });
});

describe('DELETE /events/:id', () => {
  it('204 dans le périmètre, 404 hors périmètre (comme inexistant), 404 inexistant', async () => {
    const h = harness();
    const mine = await h.events.create({ ...INPUT, teamId: 't2' });
    const other = await h.events.create({ ...INPUT, teamId: 't1' });
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    // Hors périmètre : 404 EVENT_NOT_FOUND, indistinguable d'un id inexistant, et
    // l'événement d'une autre équipe n'est pas supprimé.
    const outOfScope = await coach(`/api/events/${other.id}`, {
      method: 'DELETE',
    });
    expect(outOfScope.status).toBe(404);
    await expect(outOfScope.json()).resolves.toEqual({
      error: { code: 'EVENT_NOT_FOUND', message: expect.any(String) },
    });
    expect(
      (await coach('/api/events/ghost', { method: 'DELETE' })).status,
    ).toBe(404);
    expect(await h.events.findById(other.id)).not.toBeNull();
    expect(
      (await coach(`/api/events/${mine.id}`, { method: 'DELETE' })).status,
    ).toBe(204);
    expect(await h.events.findById(mine.id)).toBeNull();
    const res = await coach(`/api/events/${mine.id}`, { method: 'DELETE' });
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({
      error: { code: 'EVENT_NOT_FOUND', message: expect.any(String) },
    });
  });
});
