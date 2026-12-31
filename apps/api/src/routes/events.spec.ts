import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import { UserRepository } from '../auth/users';
import { hashPassword } from '../auth/password';
import { EventRepository } from '../evenements/events';
import { OfficialResponseRepository } from '../evenements/official-responses';
import type { MatchOfficialsSeed } from '../evenements/events';
import { notifyOfficialsAdminsOfPendingMatch } from '../evenements/pending-match-notification';
import { notifyEligibleOfficialsOfOpenMatch } from '../evenements/match-open-notification';
import {
  EMPTY_REQUIREMENT,
  EVENT_TEXT_MAX,
  plannedInvitation,
  seriesUntilMax,
} from '@pumas/shared-contracts';
import type {
  DiplomaCode,
  EventInput,
  EventListItemDto,
  MatchEventDto,
  MatchOfficialsDetailDto,
  OfficialsRequirement,
  Role,
  TeamEventInput,
  MyResponseDto,
} from '@pumas/shared-contracts';

vi.mock('../evenements/pending-match-notification', () => ({
  notifyOfficialsAdminsOfPendingMatch: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../evenements/match-open-notification', () => ({
  notifyEligibleOfficialsOfOpenMatch: vi.fn().mockResolvedValue(undefined),
}));
// The attendance side effects run on real SQLite (`events-attendance.spec.ts`).
vi.mock('../attendance/attendance-notifications', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../attendance/attendance-notifications')
  >()),
  sendAttendanceNotifications: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../attendance/attendance-schedule', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../attendance/attendance-schedule')
  >()),
  runAttendancePass: vi.fn().mockResolvedValue(undefined),
  // The fake D1 does not mirror the reminders statement.
  remindersStatement: vi.fn().mockReturnValue(null),
}));
const TEAM_INVITATION = { leadDays: 7, mode: 'team', inviteeIds: [] } as const;

const pendingMock = vi.mocked(notifyOfficialsAdminsOfPendingMatch);
const openMock = vi.mocked(notifyEligibleOfficialsOfOpenMatch);
beforeEach(() => {
  pendingMock.mockClear();
  openMock.mockClear();
});

/** Match already validated by an admin (former rule: visible to officials). */
const validated = (requirement: OfficialsRequirement): MatchOfficialsSeed => ({
  requirement,
  validatedBy: 'seed-admin',
});

/** Marks a validated match as open to the officials (they may answer). */
function openToOfficials(h: ReturnType<typeof harness>, eventId: string) {
  const row = h.db.matchOfficials.find((r) => r.event_id === eventId);
  if (row) row.opened_at = '2026-09-01T10:00:00.000Z';
}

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

/** Creates an account with its roles and attached teams, then returns a logged-in client. */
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
    teamIds,
    playedTeamIds: [],
    roles,
  });
  const cli = h.client();
  await cli(
    '/api/auth/login',
    json('POST', { email, password: 'password123' }),
  );
  return cli;
}

export const INPUT: TeamEventInput = {
  teamId: 't1',
  type: 'entrainement',
  title: null,
  startsAt: '2026-09-23T18:00',
  endsAt: '2026-09-23T19:30',
  meetingAt: null,
  location: null,
  notes: null,
};

/** An upcoming slot (the real clock is used by the routes). */
const FUTURE = {
  startsAt: '2099-09-23T18:00',
  endsAt: '2099-09-23T19:30',
};

async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

/** Team of a stored event; only a match or a training carries one. */
async function teamIdOf(h: ReturnType<typeof harness>, id: string) {
  const event = await h.events.findById(id);
  return event && 'teamId' in event ? event.teamId : undefined;
}

/** Creates an official account with its diplomas and returns its logged-in client. */
async function loginOfficial(
  h: ReturnType<typeof harness>,
  email: string,
  diplomas: DiplomaCode[],
  extraRoles: Role[] = [],
  teamIds: string[] = [],
) {
  const u = await h.users.create({
    email,
    password: await hashPassword('password123'),
    firstName: email.split('@')[0],
    lastName: 'Off',
    birthDate: '1990-01-01',
  });
  await h.users.updateAccount(u.id, {
    firstName: email.split('@')[0],
    lastName: 'Off',
    birthDate: '1990-01-01',
    licenceNumber: null,
    teamIds,
    playedTeamIds: [],
    roles: ['officiel', ...extraRoles],
  });
  await h.users.replaceDiplomas(
    u.id,
    diplomas.map((code) => ({ code, obtainedAt: null })),
  );
  const cli = h.client();
  await cli(
    '/api/auth/login',
    json('POST', { email, password: 'password123' }),
  );
  return { cli, id: u.id };
}

const REQ = {
  arbitre: { count: 2, minLevel: 1 },
  scoreur: { count: 1, minLevel: 2 },
};
const WINDOW = '/api/events?from=2026-09-01&to=2026-09-30';

describe('/events — accès', () => {
  it('401 anonyme, 200 sans rôle, 200 pour chacun des six rôles seul', async () => {
    const h = harness();
    expect((await h.client()('/api/events/teams')).status).toBe(401);
    expect(
      (await (await loginAs(h, 'n@x.fr', []))('/api/events/teams')).status,
    ).toBe(200);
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
    expect(
      (await (await loginAs(h, 'o@x.fr', ['officiel']))('/api/events/teams'))
        .status,
    ).toBe(200);
    expect(
      (
        await (
          await loginAs(h, 'oa@x.fr', ['officiel-admin'])
        )('/api/events/teams')
      ).status,
    ).toBe(200);
    expect(
      (await (await loginAs(h, 'j@x.fr', ['joueur']))('/api/events/teams'))
        .status,
    ).toBe(200);
    expect(
      (await (await loginAs(h, 'p@x.fr', ['parent']))('/api/events/teams'))
        .status,
    ).toBe(200);
  });
});

describe('GET /events/teams', () => {
  it('toutes les équipes pour un bureau-admin, triées par nom, éditables', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await body<{ teams: { id: string; editable: boolean }[] }>(
      await admin('/api/events/teams'),
    );
    expect(res.teams).toMatchObject([
      { id: 't3', editable: true },
      { id: 't1', editable: true },
      { id: 't2', editable: true },
    ]);
  });

  it('seulement les équipes rattachées pour un coach, éditables ; vide sans rattachement', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    expect(
      (
        await body<{ teams: { id: string; editable: boolean }[] }>(
          await coach('/api/events/teams'),
        )
      ).teams,
    ).toMatchObject([{ id: 't2', editable: true }]);
    const alone = await loginAs(h, 'solo@x.fr', ['coach']);
    expect(await body(await alone('/api/events/teams'))).toEqual({ teams: [] });
  });
});

describe('/events — diplômes effectifs chargés à la demande', () => {
  const diplomaReads = (prepare: { mock: { calls: unknown[][] } }) =>
    prepare.mock.calls.filter(([sql]) => String(sql).includes('FROM diplomas'))
      .length;

  it('coach : GET /events/teams et POST /events ne lisent pas la table diplomas', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const prepare = vi.spyOn(h.db, 'prepare');
    expect((await coach('/api/events/teams')).status).toBe(200);
    expect(
      (await coach('/api/events', json('POST', { ...INPUT, ...FUTURE })))
        .status,
    ).toBe(201);
    expect(diplomaReads(prepare)).toBe(0);
  });

  it('officiel : GET /events lit la table diplomas une seule fois (accès + officiels du club)', async () => {
    const h = harness();
    const { cli } = await loginOfficial(h, 'o@x.fr', ['AF1']);
    const prepare = vi.spyOn(h.db, 'prepare');
    expect((await cli(WINDOW)).status).toBe(200);
    expect(diplomaReads(prepare)).toBe(1);
  });
});

describe('GET /events', () => {
  async function seedEvents(h: ReturnType<typeof harness>) {
    const a = await h.events.create(
      {
        ...INPUT,
        teamId: 't1',
        startsAt: '2026-09-05T15:00',
        endsAt: '2026-09-05T17:00',
        type: 'match',
      },
      validated(EMPTY_REQUIREMENT),
      TEAM_INVITATION,
    );
    const b = await h.events.create(
      {
        ...INPUT,
        teamId: 't2',
        startsAt: '2026-09-09T18:00',
        endsAt: '2026-09-09T19:30',
      },
      null,
      TEAM_INVITATION,
    );
    const c = await h.events.create(
      {
        ...INPUT,
        teamId: 't1',
        startsAt: '2026-10-03T15:00',
        endsAt: '2026-10-03T17:00',
      },
      null,
      TEAM_INVITATION,
    );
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
    // 2026-01-01 → 2027-02-04 = 400 inclusive days (EVENT_WINDOW_MAX_DAYS); +1 day exceeds it.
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
    const all = await body<{ events: { event: { id: string } }[] }>(
      await admin('/api/events?from=2026-09-05&to=2026-09-30'),
    );
    expect(all.events.map((i) => i.event.id)).toEqual([a.id, b.id]);
    const t1 = await body<{ events: { event: { id: string } }[] }>(
      await admin('/api/events?from=2026-09-01&to=2026-09-30&teamId=t1'),
    );
    expect(t1.events.map((i) => i.event.id)).toEqual([a.id]);
    const trainings = await body<{ events: { event: { id: string } }[] }>(
      await admin(
        '/api/events?from=2026-09-01&to=2026-09-30&type=entrainement',
      ),
    );
    expect(trainings.events.map((i) => i.event.id)).toEqual([b.id]);
  });

  it('coach : lecture filtrée sur ses équipes, 403 TEAM_FORBIDDEN sur un teamId hors périmètre, vide sans équipe', async () => {
    const h = harness();
    const { b } = await seedEvents(h);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    const mine = await body<{ events: { event: { id: string } }[] }>(
      await coach('/api/events?from=2026-09-01&to=2026-09-30'),
    );
    expect(mine.events.map((i) => i.event.id)).toEqual([b.id]);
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

  it('un évènement créé sans délai invite 7 jours avant', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await admin('/api/events', json('POST', INPUT));
    expect(res.status).toBe(201);
    const { event } = await body<{
      event: { startsAt: string; invitation: unknown };
    }>(res);
    expect(event.invitation).toEqual(plannedInvitation(event.startsAt));
  });

  it('un délai fourni à la création est repris', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await admin(
      '/api/events',
      json('POST', { ...INPUT, inviteLeadDays: 3 }),
    );
    const { event } = await body<{
      event: { startsAt: string; invitation: unknown };
    }>(res);
    expect(event.invitation).toEqual(plannedInvitation(event.startsAt, 3));
  });

  it('POST /events accepte un délai de 365 jours', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await admin(
      '/api/events',
      json('POST', { ...INPUT, inviteLeadDays: 365 }),
    );
    expect(res.status).toBe(201);
    const { event } = await body<{
      event: {
        startsAt: string;
        invitation: { leadDays: number; inviteAt: string };
      };
    }>(res);
    expect(event.startsAt).toBe('2026-09-23T18:00');
    expect(event.invitation.leadDays).toBe(365);
    expect(event.invitation.inviteAt).toBe('2025-09-23T18:00');
  });

  it('un délai de 366 jours est refusé', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await admin(
      '/api/events',
      json('POST', { ...INPUT, inviteLeadDays: 366 }),
    );
    expect(res.status).toBe(400);
    expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
      'VALIDATION_ERROR',
    );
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
    const created = await h.events.create(INPUT, null, TEAM_INVITATION);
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

  it('modifier sans champ d’invitation garde le délai', async () => {
    const h = harness();
    const created = await h.events.create(INPUT, null, {
      ...TEAM_INVITATION,
      leadDays: 3,
    });
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await admin(
      `/api/events/${created.id}`,
      json('PUT', { ...INPUT, title: 'Autre' }),
    );
    expect(res.status).toBe(200);
    const { event } = await body<{
      event: { invitation: { leadDays: number } };
    }>(res);
    expect(event.invitation.leadDays).toBe(3);
  });

  it('coach : 404 (comme inexistant) si l’événement est hors périmètre, 403 si l’équipe cible l’est, 200 sinon', async () => {
    const h = harness();
    const mine = await h.events.create(
      { ...INPUT, teamId: 't2' },
      null,
      TEAM_INVITATION,
    );
    const other = await h.events.create(
      { ...INPUT, teamId: 't1' },
      null,
      TEAM_INVITATION,
    );
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2', 't3']);
    // Out-of-scope event: 404 EVENT_NOT_FOUND, identical to a nonexistent id
    // (no existence oracle). Holds even with an invalid body (before parsing).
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
    expect(await teamIdOf(h, other.id)).toBe('t1'); // unchanged
    // In-scope event moved to an out-of-scope team: 403.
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
    expect(await teamIdOf(h, mine.id)).toBe('t3');
  });

  it('400 sur règle temporelle violée, la ligne reste inchangée', async () => {
    const h = harness();
    const created = await h.events.create(INPUT, null, TEAM_INVITATION);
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
    const mine = await h.events.create(
      { ...INPUT, teamId: 't2' },
      null,
      TEAM_INVITATION,
    );
    const other = await h.events.create(
      { ...INPUT, teamId: 't1' },
      null,
      TEAM_INVITATION,
    );
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    // Out of scope: 404 EVENT_NOT_FOUND, indistinguishable from a nonexistent id,
    // and the other team's event is not deleted.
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

describe('POST /events — volet officiels (DF-010)', () => {
  const REQ = {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  };

  it('coach : besoin proposé = défaut d’équipe, à valider, admins notifiés (sans l’appelant)', async () => {
    const h = harness();
    h.db.teamOfficialDefaults.push({
      team_id: 't1',
      arbitres_count: 2,
      arbitres_min_level: 1,
      scoreurs_count: 1,
      scoreurs_min_level: 1,
    });
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await coach(
      '/api/events',
      json('POST', { ...INPUT, ...FUTURE, type: 'match' }),
    );
    expect(res.status).toBe(201);
    const { event } = await body<{ event: MatchEventDto }>(res);
    expect(event).toMatchObject({
      type: 'match',
      officials: REQ,
      officialsValidatedAt: null,
      locked: false,
    });
    expect(pendingMock).toHaveBeenCalledTimes(1);
    const coachId = h.db.users.find((u) => u.email === 'c@x.fr')?.id;
    expect(coachId).toBeDefined();
    expect(pendingMock.mock.calls[0][1]).toBe(coachId);
    expect(openMock).not.toHaveBeenCalled();
  });

  it('coach crée un match passé : à valider mais aucune notification « à valider »', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await coach(
      '/api/events',
      json('POST', { ...INPUT, type: 'match' }),
    );
    expect(res.status).toBe(201);
    expect(
      (await body<{ event: MatchEventDto }>(res)).event.officialsValidatedAt,
    ).toBeNull();
    expect(pendingMock).not.toHaveBeenCalled();
    expect(openMock).not.toHaveBeenCalled();
  });

  it('coach sur une équipe sans défaut : proposition 0 × 0, à valider', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    const res = await coach(
      '/api/events',
      json('POST', { ...INPUT, teamId: 't2', type: 'match' }),
    );
    expect(res.status).toBe(201);
    expect((await body<{ event: MatchEventDto }>(res)).event).toMatchObject({
      officials: EMPTY_REQUIREMENT,
      officialsValidatedAt: null,
    });
  });

  it('bureau-admin sans officiel-admin : même règle (à valider) ; officials dans le corps → 403 FORBIDDEN', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const res = await admin(
      '/api/events',
      json('POST', { ...INPUT, type: 'match' }),
    );
    expect(
      (await body<{ event: MatchEventDto }>(res)).event.officialsValidatedAt,
    ).toBeNull();
    const refused = await admin(
      '/api/events',
      json('POST', { ...INPUT, type: 'match', officials: REQ }),
    );
    expect(refused.status).toBe(403);
    expect((await body<{ error: { code: string } }>(refused)).error.code).toBe(
      'FORBIDDEN',
    );
    expect(h.db.events).toHaveLength(1);
  });

  it('coach + officiel-admin avec officials : match validé à la création, officiels notifiés, pas les admins', async () => {
    const h = harness();
    const both = await loginAs(
      h,
      'b@x.fr',
      ['coach', 'officiel-admin'],
      ['t1'],
    );
    const res = await both(
      '/api/events',
      json('POST', {
        ...INPUT,
        ...FUTURE,
        type: 'match',
        officials: REQ,
        officialsLeadDays: 0,
      }),
    );
    expect(res.status).toBe(201);
    const { event } = await body<{ event: MatchEventDto }>(res);
    expect(event.officials).toEqual(REQ);
    expect(event.officialsValidatedAt).not.toBeNull();
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock.mock.calls[0][2]).toBe('U13');
    expect(pendingMock).not.toHaveBeenCalled();
  });

  it('entraînement avec officials → 400 ; officials invalide → 400', async () => {
    const h = harness();
    const both = await loginAs(
      h,
      'b@x.fr',
      ['coach', 'officiel-admin'],
      ['t1'],
    );
    expect(
      (await both('/api/events', json('POST', { ...INPUT, officials: REQ })))
        .status,
    ).toBe(400);
    expect(
      (
        await both(
          '/api/events',
          json('POST', {
            ...INPUT,
            type: 'match',
            officials: { arbitre: { count: 1, minLevel: null } },
          }),
        )
      ).status,
    ).toBe(400);
  });
});

describe('PUT /events/:id — volet officiels (DF-010)', () => {
  const REQ = {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  };

  it('officials dans le corps → 400 pour tous (le besoin passe par /officiels/besoin)', async () => {
    const h = harness();
    const both = await loginAs(h, 'b@x.fr', ['bureau-admin', 'officiel-admin']);
    const m = await h.events.create(
      { ...INPUT, type: 'match' },
      validated(REQ),
      TEAM_INVITATION,
    );
    const res = await both(
      `/api/events/${m.id}`,
      json('PUT', { ...INPUT, type: 'match', officials: REQ }),
    );
    expect(res.status).toBe(400);
  });

  it('changement d’équipe d’un match validé : besoin intact ; d’un match à valider : proposition recopiée', async () => {
    const h = harness();
    h.db.teamOfficialDefaults.push({
      team_id: 't2',
      arbitres_count: 1,
      arbitres_min_level: 2,
      scoreurs_count: 0,
      scoreurs_min_level: null,
    });
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const ok = await h.events.create(
      { ...INPUT, type: 'match' },
      validated(REQ),
      TEAM_INVITATION,
    );
    const pending = await h.events.create(
      { ...INPUT, type: 'match' },
      { requirement: REQ, validatedBy: null },
      TEAM_INVITATION,
    );
    const r1 = await admin(
      `/api/events/${ok.id}`,
      json('PUT', { ...INPUT, type: 'match', teamId: 't2' }),
    );
    expect((await body<{ event: MatchEventDto }>(r1)).event).toMatchObject({
      officials: REQ,
      officialsValidatedAt: (ok as MatchEventDto).officialsValidatedAt,
    });
    const r2 = await admin(
      `/api/events/${pending.id}`,
      json('PUT', { ...INPUT, type: 'match', teamId: 't2' }),
    );
    expect((await body<{ event: MatchEventDto }>(r2)).event).toMatchObject({
      officials: {
        arbitre: { count: 1, minLevel: 2 },
        scoreur: { count: 0, minLevel: null },
      },
      officialsValidatedAt: null,
    });
    expect(pendingMock).not.toHaveBeenCalled();
    expect(openMock).not.toHaveBeenCalled();
  });

  it('entraînement → match : proposition, à valider, admins notifiés ; match → entraînement : volet supprimé', async () => {
    const h = harness();
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const t = await h.events.create(INPUT, null, TEAM_INVITATION);
    const past = await coach(
      `/api/events/${t.id}`,
      json('PUT', { ...INPUT, type: 'match' }),
    );
    expect(past.status).toBe(200);
    expect(pendingMock).not.toHaveBeenCalled();
    await coach(`/api/events/${t.id}`, json('PUT', INPUT));
    const r = await coach(
      `/api/events/${t.id}`,
      json('PUT', { ...INPUT, ...FUTURE, type: 'match' }),
    );
    expect(r.status).toBe(200);
    expect((await body<{ event: MatchEventDto }>(r)).event).toMatchObject({
      type: 'match',
      officials: EMPTY_REQUIREMENT,
      officialsValidatedAt: null,
    });
    expect(pendingMock).toHaveBeenCalledTimes(1);
    const back = await coach(
      `/api/events/${t.id}`,
      json('PUT', { ...INPUT, ...FUTURE }),
    );
    expect((await body<{ event: { type: string } }>(back)).event.type).toBe(
      'entrainement',
    );
    expect(h.db.matchOfficials.some((x) => x.event_id === t.id)).toBe(false);
  });
});

describe('GET /events/:id', () => {
  const REQ = {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  };

  it('renvoie l’item (event, editable, officials) à qui voit l’évènement', async () => {
    const h = harness();
    const m = await h.events.create(
      { ...INPUT, type: 'match' },
      validated(REQ),
      TEAM_INVITATION,
    );
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await coach(`/api/events/${m.id}`);
    expect(res.status).toBe(200);
    const item = await body<EventListItemDto>(res);
    expect(item.event.id).toBe(m.id);
    expect(item.editable).toBe(true);
    expect(item.officials?.validated).toBe(true);
  });

  it('404 EVENT_NOT_FOUND : inexistant, hors périmètre, et match à valider pour un officiel éligible', async () => {
    const h = harness();
    const pending = await h.events.create(
      { ...INPUT, type: 'match' },
      { requirement: REQ, validatedBy: null },
      TEAM_INVITATION,
    );
    const { cli: official } = await loginOfficial(h, 'af1@x.fr', ['AF1']);
    const bodies: unknown[] = [];
    for (const id of [pending.id, 'ghost']) {
      const res = await official(`/api/events/${id}`);
      expect(res.status).toBe(404);
      bodies.push(await res.json());
    }
    // Same body for a pending match and a missing id: no existence oracle.
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[0]).toEqual({
      error: { code: 'EVENT_NOT_FOUND', message: expect.any(String) },
    });
    const other = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    expect((await other(`/api/events/${pending.id}`)).status).toBe(404);
  });
});

describe('GET /events/teams — officiels', () => {
  it('un officiel ou un officiel-admin voit toutes les équipes, aucune éditable ; un coach+officiel voit tout avec editable sur ses équipes', async () => {
    const h = harness();
    const { cli: off } = await loginOfficial(h, 'o@x.fr', ['AF1']);
    const teams = (await (await off('/api/events/teams')).json()) as {
      teams: { id: string; editable: boolean; officialDefaults: unknown }[];
    };
    expect(teams.teams.map((t) => [t.id, t.editable])).toEqual([
      ['t3', false],
      ['t1', false],
      ['t2', false],
    ]);
    expect('officialDefaults' in teams.teams[0]).toBe(true);
    const coachOff = await loginAs(h, 'co@x.fr', ['coach', 'officiel'], ['t2']);
    const mixed = (await (await coachOff('/api/events/teams')).json()) as {
      teams: { id: string; editable: boolean }[];
    };
    expect(mixed.teams.map((t) => [t.id, t.editable])).toEqual([
      ['t3', false],
      ['t1', false],
      ['t2', true],
    ]);
  });
});

describe('GET /events — union des périmètres', () => {
  // Dated fixtures: clock frozen before m1 (2026-09-26T13:00) so that
  // `canRespond` (which compares to the real time) stays stable over time.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-24T10:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function seedEvents(h: ReturnType<typeof harness>) {
    const m1 = await h.events.create(
      {
        ...INPUT,
        teamId: 't1',
        type: 'match',
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      },
      validated(REQ),
      TEAM_INVITATION,
    );
    openToOfficials(h, m1.id);
    const m2 = await h.events.create(
      {
        ...INPUT,
        teamId: 't2',
        type: 'match',
        startsAt: '2026-09-27T13:00',
        endsAt: '2026-09-27T15:00',
      },
      validated(EMPTY_REQUIREMENT),
      TEAM_INVITATION,
    );
    const tr = await h.events.create(
      {
        ...INPUT,
        teamId: 't1',
        startsAt: '2026-09-23T18:00',
        endsAt: '2026-09-23T19:30',
      },
      null,
      TEAM_INVITATION,
    );
    return { m1, m2, tr };
  }
  const ids = async (res: Response) =>
    (
      (await res.json()) as {
        events: { event: { id: string }; editable: boolean }[];
      }
    ).events;

  it('coach : ses équipes, entraînements compris, editable ; officiel : seuls les matchs où il est éligible, non éditables, avec mine', async () => {
    const h = harness();
    const { m1, tr } = await seedEvents(h);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    expect(
      (await ids(await coach(WINDOW))).map((i) => [i.event.id, i.editable]),
    ).toEqual([
      [tr.id, true],
      [m1.id, true],
    ]);
    const { cli: off } = await loginOfficial(h, 'o@x.fr', ['AF1']);
    const list = (await (await off(WINDOW)).json()) as {
      events: {
        event: { id: string };
        editable: boolean;
        officials: {
          staffing: string;
          mine: { eligiblePosts: string[]; canRespond: boolean };
        };
      }[];
    };
    expect(list.events.map((i) => i.event.id)).toEqual([m1.id]);
    expect(list.events[0].editable).toBe(false);
    expect(list.events[0].officials).toMatchObject({
      staffing: 'insufficient',
      mine: { eligiblePosts: ['arbitre'], canRespond: true },
    });
  });

  it('officiel-admin : tous les matchs, aucun entraînement ; un match à 0 × 0 a staffing none et mine null', async () => {
    const h = harness();
    const { m1, m2 } = await seedEvents(h);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const list = (await (await oa(WINDOW)).json()) as {
      events: {
        event: { id: string };
        officials: { staffing: string; mine: unknown };
      }[];
    };
    expect(list.events.map((i) => i.event.id)).toEqual([m1.id, m2.id]);
    expect(list.events[1].officials).toMatchObject({
      staffing: 'none',
      mine: null,
    });
  });

  it('officiel non éligible sans réponse : rien ; avec une réponse : le match reste visible', async () => {
    const h = harness();
    const { m1 } = await seedEvents(h);
    const { cli: off, id } = await loginOfficial(h, 'o@x.fr', ['SF1']);
    expect(await ids(await off(WINDOW))).toEqual([]);
    h.db.officialResponses.push({
      event_id: m1.id,
      user_id: id,
      post: 'scoreur',
      response: 'present',
      retained: 0,
      updated_at: '',
    });
    expect((await ids(await off(WINDOW))).map((i) => i.event.id)).toEqual([
      m1.id,
    ]);
  });

  it('officiel-admin + officiel : voit tout et répond sur les matchs éligibles ; entraînements d’un coach cumulé toujours éditables', async () => {
    const h = harness();
    const { m1, m2, tr } = await seedEvents(h);
    const { cli } = await loginOfficial(
      h,
      'oa@x.fr',
      ['AF2_B'],
      ['officiel-admin', 'coach'],
      ['t1'],
    );
    const list = (await (await cli(WINDOW)).json()) as {
      events: {
        event: { id: string };
        editable: boolean;
        officials: { mine: { eligiblePosts: string[] } | null } | null;
      }[];
    };
    expect(list.events.map((i) => [i.event.id, i.editable])).toEqual([
      [tr.id, true],
      [m1.id, true],
      [m2.id, false],
    ]);
    expect(list.events[1].officials?.mine?.eligiblePosts).toEqual(['arbitre']);
  });

  it('officiel : un match à valider n’apparaît pas ; l’officiel-admin et le coach le voient avec validated=false', async () => {
    const h = harness();
    const REQ = {
      arbitre: { count: 1, minLevel: 1 },
      scoreur: { count: 0, minLevel: null },
    };
    const pending = await h.events.create(
      {
        ...INPUT,
        type: 'match',
        startsAt: '2026-09-23T15:00',
        endsAt: '2026-09-23T17:00',
      },
      { requirement: REQ, validatedBy: null },
      TEAM_INVITATION,
    );
    const q = '/api/events?from=2026-09-01&to=2026-09-30';
    const { cli: official } = await loginOfficial(h, 'af1@x.fr', ['AF1']);
    expect(
      (
        await body<{ events: EventListItemDto[] }>(await official(q))
      ).events.map((i) => i.event.id),
    ).not.toContain(pending.id);
    for (const viewer of [
      await loginAs(h, 'oa@x.fr', ['officiel-admin']),
      await loginAs(h, 'c@x.fr', ['coach'], ['t1']),
    ]) {
      const seen = (
        await body<{ events: EventListItemDto[] }>(await viewer(q))
      ).events.find((i) => i.event.id === pending.id);
      expect(seen?.officials?.validated).toBe(false);
    }
  });

  it('filtre teamId : 403 seulement si l’équipe n’est visible par aucun périmètre', async () => {
    const h = harness();
    await seedEvents(h);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    expect((await coach(`${WINDOW}&teamId=t2`)).status).toBe(403);
    const { cli: off } = await loginOfficial(h, 'o@x.fr', ['AF1']);
    expect((await off(`${WINDOW}&teamId=t2`)).status).toBe(200);
  });
});

describe('GET /events/:id/officiels', () => {
  it('404 invisible, 400 NOT_A_MATCH sur un entraînement, détail projeté par rôle', async () => {
    const h = harness();
    const m1 = await h.events.create(
      {
        ...INPUT,
        teamId: 't1',
        type: 'match',
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      },
      validated(REQ),
      TEAM_INVITATION,
    );
    const tr = await h.events.create(
      { ...INPUT, teamId: 't1' },
      null,
      TEAM_INVITATION,
    );
    const { cli: off, id } = await loginOfficial(h, 'o@x.fr', ['AF1']);
    const { cli: other } = await loginOfficial(h, 'p@x.fr', ['SF1']);
    h.db.officialResponses.push({
      event_id: m1.id,
      user_id: id,
      post: 'arbitre',
      response: 'present',
      retained: 0,
      updated_at: '',
    });
    expect((await other(`/api/events/${m1.id}/officiels`)).status).toBe(404);
    expect((await off(`/api/events/${tr.id}/officiels`)).status).toBe(404);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    expect((await coach(`/api/events/${tr.id}/officiels`)).status).toBe(400);
    const mine = (await (
      await off(`/api/events/${m1.id}/officiels`)
    ).json()) as {
      officials: {
        admin: unknown;
        retained: unknown;
        mine: { response: unknown };
      };
    };
    expect(mine.officials.admin).toBeNull();
    expect(mine.officials.retained).toEqual({ arbitre: [], scoreur: [] });
    expect(mine.officials.mine.response).toEqual({
      response: 'present',
      post: 'arbitre',
    });
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const detail = (await (
      await oa(`/api/events/${m1.id}/officiels`)
    ).json()) as {
      officials: {
        admin: { candidates: { userId: string; response: unknown }[] };
      };
    };
    expect(detail.officials.admin.candidates.map((c) => c.userId)).toEqual([
      id,
    ]);
  });
});

describe('PUT / DELETE /events — match verrouillé', () => {
  async function lockedMatch(h: ReturnType<typeof harness>) {
    const m = await h.events.create(
      {
        ...INPUT,
        type: 'match',
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      },
      validated(REQ),
      TEAM_INVITATION,
    );
    h.db.matchOfficials.find((r) => r.event_id === m.id)!.locked_at =
      '2026-09-22T16:42:00.000Z';
    return m;
  }

  it('type modifié → 409 MATCH_LOCKED ; horaires/lieu modifiables ; suppression refusée puis acceptée après déverrouillage', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const m = await lockedMatch(h);
    const body = {
      ...INPUT,
      type: 'match',
      startsAt: '2026-09-26T13:00',
      endsAt: '2026-09-26T15:00',
    };
    const retyped = await admin(
      `/api/events/${m.id}`,
      json('PUT', {
        ...INPUT,
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      }),
    );
    expect(retyped.status).toBe(409);
    expect(
      ((await retyped.json()) as { error: { code: string } }).error.code,
    ).toBe('MATCH_LOCKED');
    const moved = await admin(
      `/api/events/${m.id}`,
      json('PUT', {
        ...body,
        location: 'Nay',
        startsAt: '2026-09-26T14:00',
        endsAt: '2026-09-26T16:00',
      }),
    );
    expect(moved.status).toBe(200);
    expect(
      ((await moved.json()) as { event: { location: string; locked: boolean } })
        .event,
    ).toMatchObject({ location: 'Nay', locked: true });
    expect(
      (await admin(`/api/events/${m.id}`, { method: 'DELETE' })).status,
    ).toBe(409);
    h.db.matchOfficials.find((r) => r.event_id === m.id)!.locked_at = null;
    expect(
      (await admin(`/api/events/${m.id}`, { method: 'DELETE' })).status,
    ).toBe(204);
  });

  it('un officiel seul ne peut rien écrire (403 TEAM_FORBIDDEN), même sur un match qu’il voit', async () => {
    const h = harness();
    const m = await h.events.create(
      {
        ...INPUT,
        type: 'match',
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      },
      validated(REQ),
      TEAM_INVITATION,
    );
    const { cli: off } = await loginOfficial(h, 'o@x.fr', ['AF1']);
    expect(
      (
        await off(
          '/api/events',
          json('POST', { ...INPUT, type: 'match', officials: REQ }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await off(
          `/api/events/${m.id}`,
          json('PUT', { ...INPUT, type: 'match', officials: REQ }),
        )
      ).status,
    ).toBe(404);
    expect(
      (await off(`/api/events/${m.id}`, { method: 'DELETE' })).status,
    ).toBe(404);
  });
});

describe('PUT /events/:id/officiels/reponse', () => {
  async function match(
    h: ReturnType<typeof harness>,
    startsAt = '2099-09-26T13:00',
  ) {
    const created = await h.events.create(
      {
        ...INPUT,
        type: 'match',
        startsAt,
        endsAt: `${startsAt.slice(0, 10)}T15:00`,
      },
      validated(REQ),
      TEAM_INVITATION,
    );
    openToOfficials(h, created.id);
    return created;
  }
  const respond = (
    cli: Awaited<ReturnType<typeof loginAs>>,
    id: string,
    body: unknown,
  ) => cli(`/api/events/${id}/officiels/reponse`, json('PUT', body));

  it('présent sur un poste éligible → 200 avec résumé ; poste non éligible → 403 NOT_ELIGIBLE ; absent efface le poste ; corps invalide → 400', async () => {
    const h = harness();
    const m = await match(h);
    const { cli: off } = await loginOfficial(h, 'o@x.fr', ['AF1', 'SF1']);
    const ok = await respond(off, m.id, {
      response: 'present',
      post: 'arbitre',
    });
    expect(ok.status).toBe(200);
    expect(
      ((await ok.json()) as { officials: { counts: unknown; mine: unknown } })
        .officials,
    ).toMatchObject({
      counts: { arbitre: { present: 1, retained: 0 } },
      mine: { response: { response: 'present', post: 'arbitre' } },
    });
    const no = await respond(off, m.id, {
      response: 'present',
      post: 'scoreur',
    });
    expect(no.status).toBe(403);
    expect(((await no.json()) as { error: { code: string } }).error.code).toBe(
      'NOT_ELIGIBLE',
    );
    const abs = await respond(off, m.id, { response: 'absent' });
    expect(
      (
        (await abs.json()) as {
          officials: {
            counts: { arbitre: { present: number } };
            mine: { response: unknown };
          };
        }
      ).officials,
    ).toMatchObject({
      counts: { arbitre: { present: 0 } },
      mine: { response: { response: 'absent' } },
    });
    expect(h.db.officialResponses).toHaveLength(1);
    expect((await respond(off, m.id, { response: 'oui' })).status).toBe(400);
  });

  it('403 sans rôle officiel, 404 match invisible, 400 sur un entraînement, 409 verrouillé, 409 commencé', async () => {
    const h = harness();
    const m = await match(h);
    const tr = await h.events.create(
      { ...INPUT, teamId: 't1' },
      null,
      TEAM_INVITATION,
    );
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    expect((await respond(coach, m.id, { response: 'absent' })).status).toBe(
      403,
    );
    const { cli: off } = await loginOfficial(
      h,
      'o@x.fr',
      ['AF1'],
      ['coach'],
      ['t1'],
    );
    expect((await respond(off, tr.id, { response: 'absent' })).status).toBe(
      400,
    );
    const { cli: scorer } = await loginOfficial(h, 's@x.fr', ['SF1']);
    expect((await respond(scorer, m.id, { response: 'absent' })).status).toBe(
      404,
    );
    h.db.matchOfficials.find((r) => r.event_id === m.id)!.locked_at = 'x';
    const locked = await respond(off, m.id, { response: 'absent' });
    expect(locked.status).toBe(409);
    expect(
      ((await locked.json()) as { error: { code: string } }).error.code,
    ).toBe('MATCH_LOCKED');
    const past = await match(h, '2020-01-01T13:00');
    const started = await respond(off, past.id, { response: 'absent' });
    expect(started.status).toBe(409);
    expect(
      ((await started.json()) as { error: { code: string } }).error.code,
    ).toBe('MATCH_STARTED');
  });
});

describe('PUT / DELETE /events/:id/officiels/verrou', () => {
  it('officiel-admin sur un entraînement (invisible pour lui) : 404 comme un id inexistant, pas d’oracle', async () => {
    const h = harness();
    const tr = await h.events.create(
      { ...INPUT, teamId: 't1' },
      null,
      TEAM_INVITATION,
    );
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    for (const init of [
      json('PUT', { retained: { arbitre: [], scoreur: [] } }),
      { method: 'DELETE' },
    ]) {
      for (const id of [tr.id, 'inexistant']) {
        const res = await oa(`/api/events/${id}/officiels/verrou`, init);
        expect(res.status).toBe(404);
        expect(
          ((await res.json()) as { error: { code: string } }).error.code,
        ).toBe('EVENT_NOT_FOUND');
      }
    }
    // Officiel-admin who sees the training (coach of the team): no oracle, the
    // NOT_A_MATCH business error is still served.
    const both = await loginAs(
      h,
      'both@x.fr',
      ['officiel-admin', 'coach'],
      ['t1'],
    );
    for (const init of [
      json('PUT', { retained: { arbitre: [], scoreur: [] } }),
      { method: 'DELETE' },
    ]) {
      const res = await both(`/api/events/${tr.id}/officiels/verrou`, init);
      expect(res.status).toBe(400);
      expect(
        ((await res.json()) as { error: { code: string } }).error.code,
      ).toBe('NOT_A_MATCH');
    }
  });

  it('retient des présents éligibles (plus que le besoin autorisé), refuse un absent / sans réponse inéligible / mauvais poste / non éligible, re-verrouillage 409, déverrouillage conserve les réponses', async () => {
    const h = harness();
    const m = await h.events.create(
      {
        ...INPUT,
        type: 'match',
        startsAt: '2099-09-26T13:00',
        endsAt: '2099-09-26T15:00',
      },
      validated({
        arbitre: { count: 1, minLevel: 1 },
        scoreur: { count: 1, minLevel: 2 },
      }),
      TEAM_INVITATION,
    );
    openToOfficials(h, m.id);
    const a = await loginOfficial(h, 'a@x.fr', ['AF2_B']);
    const b = await loginOfficial(h, 'b@x.fr', ['AF1']);
    const s = await loginOfficial(h, 's@x.fr', ['SF1']);
    const silent = await loginOfficial(h, 'z@x.fr', ['AF1']);
    for (const [who, post] of [
      [a, 'arbitre'],
      [b, 'arbitre'],
      [s, 'scoreur'],
    ] as const) {
      await who.cli(
        `/api/events/${m.id}/officiels/reponse`,
        json(
          'PUT',
          post === 'scoreur'
            ? { response: 'absent' }
            : { response: 'present', post },
        ),
      );
    }
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const lock = (body: unknown) =>
      oa(`/api/events/${m.id}/officiels/verrou`, json('PUT', body));
    expect(
      (await lock({ retained: { arbitre: [s.id], scoreur: [] } })).status,
    ).toBe(400); // absent
    expect(
      (await lock({ retained: { arbitre: [], scoreur: [silent.id] } })).status,
    ).toBe(400); // no response, ineligible on this post
    expect(
      (await lock({ retained: { arbitre: [], scoreur: [a.id] } })).status,
    ).toBe(400); // wrong post
    expect(
      (
        await (
          await loginOfficial(h, 'x@x.fr', ['AF1'])
        ).cli(
          `/api/events/${m.id}/officiels/verrou`,
          json('PUT', { retained: { arbitre: [], scoreur: [] } }),
        )
      ).status,
    ).toBe(403);
    const ok = await lock({ retained: { arbitre: [a.id, b.id], scoreur: [] } });
    expect(ok.status).toBe(200);
    const detail = (
      (await ok.json()) as {
        officials: {
          locked: boolean;
          staffing: string;
          retained: { arbitre: { userId: string }[] };
          admin: { candidates: unknown[] };
        };
      }
    ).officials;
    expect(detail.locked).toBe(true);
    expect(detail.staffing).toBe('insufficient');
    expect(detail.retained.arbitre.map((p) => p.userId).sort()).toEqual(
      [a.id, b.id].sort(),
    );
    expect(
      (await lock({ retained: { arbitre: [a.id], scoreur: [] } })).status,
    ).toBe(409);
    const asOfficial = (await (
      await a.cli(`/api/events/${m.id}/officiels`)
    ).json()) as {
      officials: {
        retained: { arbitre: unknown[] };
        mine: { retained: boolean };
      };
    };
    expect(asOfficial.officials.retained.arbitre).toHaveLength(2);
    expect(asOfficial.officials.mine.retained).toBe(true);
    const unlocked = await oa(`/api/events/${m.id}/officiels/verrou`, {
      method: 'DELETE',
    });
    expect(unlocked.status).toBe(200);
    expect(
      (
        (await unlocked.json()) as {
          officials: {
            locked: boolean;
            counts: { arbitre: { present: number; retained: number } };
          };
        }
      ).officials,
    ).toMatchObject({
      locked: false,
      counts: { arbitre: { present: 2, retained: 0 } },
    });
  });

  async function upcomingMatch(h: ReturnType<typeof harness>) {
    return h.events.create(
      { ...INPUT, type: 'match', ...FUTURE },
      validated({
        arbitre: { count: 1, minLevel: 1 },
        scoreur: { count: 1, minLevel: 1 },
      }),
      TEAM_INVITATION,
    );
  }

  const lockWith = (
    cli: ReturnType<ReturnType<typeof harness>['client']>,
    eventId: string,
    arbitre: string[],
    scoreur: string[] = [],
  ) =>
    cli(
      `/api/events/${eventId}/officiels/verrou`,
      json('PUT', { retained: { arbitre, scoreur } }),
    );

  const detailOf = async (res: Response) =>
    (await body<{ officials: MatchOfficialsDetailDto }>(res)).officials;

  it('retient un éligible sans réponse : retenu et compté ; après déverrouillage il reste présent et peut changer sa réponse', async () => {
    const h = harness();
    const m = await upcomingMatch(h);
    openToOfficials(h, m.id);
    const silent = await loginOfficial(h, 'z@x.fr', ['AF1']);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);

    const res = await lockWith(oa, m.id, [silent.id]);
    expect(res.status).toBe(200);
    const locked = await detailOf(res);
    expect(locked.retained.arbitre.map((p) => p.userId)).toEqual([silent.id]);
    expect(locked.counts.arbitre).toEqual({ present: 1, retained: 1 });
    expect(locked.admin?.candidates[0]).toMatchObject({
      response: { response: 'present', post: 'arbitre' },
      retained: true,
    });
    const own = await detailOf(
      await silent.cli(`/api/events/${m.id}/officiels`),
    );
    expect(own.mine?.retained).toBe(true);

    const unlocked = await detailOf(
      await oa(`/api/events/${m.id}/officiels/verrou`, { method: 'DELETE' }),
    );
    expect(unlocked.counts.arbitre).toEqual({ present: 1, retained: 0 });
    const changed = await silent.cli(
      `/api/events/${m.id}/officiels/reponse`,
      json('PUT', { response: 'absent' }),
    );
    expect(changed.status).toBe(200);
  });

  it('retient un éligible sans réponse sur un match pas encore ouvert', async () => {
    const h = harness();
    const m = await upcomingMatch(h);
    const silent = await loginOfficial(h, 'z@x.fr', ['AF1', 'SF1']);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const res = await lockWith(oa, m.id, [], [silent.id]);
    expect(res.status).toBe(200);
    expect((await detailOf(res)).retained.scoreur.map((p) => p.userId)).toEqual(
      [silent.id],
    );
  });

  it('refuse sans rien enregistrer : deux postes, inéligible, « Absent » répondu avant le verrou, diplôme périmé', async () => {
    const h = harness();
    h.db.setValidityYears('AF1', 2);
    const m = await upcomingMatch(h);
    openToOfficials(h, m.id);
    const both = await loginOfficial(h, 'z@x.fr', ['AF2_B', 'SF1']);
    const late = await loginOfficial(h, 'l@x.fr', ['SF1']);
    const expired = await loginOfficial(h, 'e@x.fr', []);
    await h.users.replaceDiplomas(expired.id, [
      { code: 'AF1', obtainedAt: '2000-01-01' },
    ]);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    await late.cli(
      `/api/events/${m.id}/officiels/reponse`,
      json('PUT', { response: 'absent' }),
    );

    for (const [arbitre, scoreur] of [
      [[both.id], [both.id]],
      [[late.id], []],
      [[], [both.id, late.id]],
      [[expired.id], []],
    ]) {
      const res = await lockWith(oa, m.id, arbitre, scoreur);
      expect(res.status).toBe(400);
      expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
        'VALIDATION_ERROR',
      );
    }
    expect((await lockWith(both.cli, m.id, [both.id])).status).toBe(403);
    expect(h.db.matchOfficials.find((r) => r.event_id === m.id)).toMatchObject({
      locked_at: null,
    });
    expect(h.db.officialResponses.map((r) => r.user_id)).toEqual([late.id]);
  });
});

describe('PUT /events/:id/officiels/besoin (DF-010)', () => {
  const REQ = {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  } as const;

  it('officiel-admin seul valide un match à valider : besoin enregistré, validé, officiels notifiés sans l’appelant', async () => {
    const h = harness();
    const pending = await h.events.create(
      { ...INPUT, ...FUTURE, type: 'match' },
      { requirement: EMPTY_REQUIREMENT, validatedBy: null },
      TEAM_INVITATION,
    );
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const res = await oa(
      `/api/events/${pending.id}/officiels/besoin`,
      json('PUT', { officials: REQ, officialsLeadDays: 0 }),
    );
    expect(res.status).toBe(200);
    const b = await body<{
      event: MatchEventDto;
      officials: MatchOfficialsDetailDto;
    }>(res);
    expect(b.event.officials).toEqual(REQ);
    expect(b.event.officialsValidatedAt).not.toBeNull();
    expect(b.officials.validated).toBe(true);
    expect(b.officials.admin).not.toBeNull();
    expect(openMock).toHaveBeenCalledTimes(1);
    const [, event, teamName, caller] = openMock.mock.calls[0];
    expect(event.id).toBe(pending.id);
    expect(teamName).toBe('U13');
    expect(caller).toBe(h.db.users.find((u) => u.email === 'oa@x.fr')?.id);
  });

  it('modification après validation : besoin remplacé, aucune notification', async () => {
    const h = harness();
    const m = await h.events.create(
      { ...INPUT, type: 'match' },
      validated(REQ),
      TEAM_INVITATION,
    );
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const next = { ...REQ, scoreur: { count: 1, minLevel: 1 } };
    const res = await oa(
      `/api/events/${m.id}/officiels/besoin`,
      json('PUT', { officials: next }),
    );
    expect(res.status).toBe(200);
    expect((await body<{ event: MatchEventDto }>(res)).event.officials).toEqual(
      next,
    );
    expect(openMock).not.toHaveBeenCalled();
  });

  it('403 FORBIDDEN coach seul (même éditeur) ; 404 inexistant ou invisible ; 400 NOT_A_MATCH ; 400 corps invalide ; 409 MATCH_LOCKED', async () => {
    const h = harness();
    const m = await h.events.create(
      { ...INPUT, type: 'match' },
      validated(REQ),
      TEAM_INVITATION,
    );
    const t = await h.events.create(INPUT, null, TEAM_INVITATION);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const forbidden = await coach(
      `/api/events/${m.id}/officiels/besoin`,
      json('PUT', { officials: REQ }),
    );
    expect(forbidden.status).toBe(403);
    expect(
      (await body<{ error: { code: string } }>(forbidden)).error.code,
    ).toBe('FORBIDDEN');
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const put = (cli: typeof oa, id: string, payload: unknown) =>
      cli(`/api/events/${id}/officiels/besoin`, json('PUT', payload));
    expect((await put(oa, 'ghost', { officials: REQ })).status).toBe(404);
    expect((await put(oa, t.id, { officials: REQ })).status).toBe(404);
    const both = await loginAs(
      h,
      'b@x.fr',
      ['officiel-admin', 'coach'],
      ['t1'],
    );
    expect((await put(both, t.id, { officials: REQ })).status).toBe(400);
    expect((await put(oa, m.id, {})).status).toBe(400);
    const row = h.db.matchOfficials.find((r) => r.event_id === m.id);
    if (row) row.locked_at = '2026-09-20T10:00:00.000Z';
    const locked = await put(oa, m.id, { officials: REQ });
    expect(locked.status).toBe(409);
    expect((await body<{ error: { code: string } }>(locked)).error.code).toBe(
      'MATCH_LOCKED',
    );
  });

  it('deux validations concurrentes d’un match à valider : une seule notification (la première validation)', async () => {
    const h = harness();
    const pending = await h.events.create(
      { ...INPUT, ...FUTURE, type: 'match' },
      { requirement: EMPTY_REQUIREMENT, validatedBy: null },
      TEAM_INVITATION,
    );
    const oa1 = await loginAs(h, 'oa1@x.fr', ['officiel-admin']);
    const oa2 = await loginAs(h, 'oa2@x.fr', ['officiel-admin']);
    const original = EventRepository.prototype.validateOfficials;
    // The second request has already read the match as pending when the
    // first one validates it end to end.
    const spy = vi
      .spyOn(EventRepository.prototype, 'validateOfficials')
      .mockImplementationOnce(async function (
        this: EventRepository,
        ...args: Parameters<EventRepository['validateOfficials']>
      ) {
        spy.mockRestore();
        const first = await oa1(
          `/api/events/${pending.id}/officiels/besoin`,
          json('PUT', { officials: REQ, officialsLeadDays: 0 }),
        );
        expect(first.status).toBe(200);
        return original.apply(this, args);
      });
    const second = await oa2(
      `/api/events/${pending.id}/officiels/besoin`,
      json('PUT', { officials: REQ, officialsLeadDays: 0 }),
    );
    expect(second.status).toBe(200);
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock.mock.calls[0][3]).toBe(
      h.db.users.find((u) => u.email === 'oa1@x.fr')?.id,
    );
    expect(
      h.db.matchOfficials.find((r) => r.event_id === pending.id)?.validated_by,
    ).toBe(h.db.users.find((u) => u.email === 'oa1@x.fr')?.id);
  });

  it('verrouillé entre la lecture et l’écriture → 409 MATCH_LOCKED, besoin inchangé ; supprimé entre-temps → 404', async () => {
    const h = harness();
    const m = await h.events.create(
      { ...INPUT, type: 'match' },
      validated(REQ),
      TEAM_INVITATION,
    );
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const original = EventRepository.prototype.validateOfficials;
    const spy = vi
      .spyOn(EventRepository.prototype, 'validateOfficials')
      .mockImplementationOnce(async function (
        this: EventRepository,
        ...args: Parameters<EventRepository['validateOfficials']>
      ) {
        const row = h.db.matchOfficials.find((r) => r.event_id === m.id);
        if (row) row.locked_at = '2026-09-20T10:00:00.000Z';
        return original.apply(this, args);
      });
    try {
      const next = { ...REQ, scoreur: { count: 1, minLevel: 1 } };
      const locked = await oa(
        `/api/events/${m.id}/officiels/besoin`,
        json('PUT', { officials: next }),
      );
      expect(locked.status).toBe(409);
      expect((await body<{ error: { code: string } }>(locked)).error.code).toBe(
        'MATCH_LOCKED',
      );
      expect((await h.events.findById(m.id)) as MatchEventDto).toMatchObject({
        officials: REQ,
      });
      const gone = await h.events.create(
        { ...INPUT, type: 'match' },
        validated(REQ),
        TEAM_INVITATION,
      );
      spy.mockImplementationOnce(async function (
        this: EventRepository,
        ...args: Parameters<EventRepository['validateOfficials']>
      ) {
        await h.events.delete(gone.id);
        return original.apply(this, args);
      });
      const missing = await oa(
        `/api/events/${gone.id}/officiels/besoin`,
        json('PUT', { officials: next }),
      );
      expect(missing.status).toBe(404);
      expect(
        (await body<{ error: { code: string } }>(missing)).error.code,
      ).toBe('EVENT_NOT_FOUND');
      expect(openMock).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('volet à valider — verrou et réponse refusés', () => {
  const REQ = {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  } as const;

  it('PUT …/verrou → 409 OFFICIALS_NOT_VALIDATED ; PUT …/reponse par un admin cumulant officiel → 409 ; par un officiel seul → 404', async () => {
    const h = harness();
    const pending = await h.events.create(
      {
        ...INPUT,
        type: 'match',
        startsAt: '2027-01-10T15:00',
        endsAt: '2027-01-10T17:00',
      },
      { requirement: REQ, validatedBy: null },
      TEAM_INVITATION,
    );
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const lock = await oa(
      `/api/events/${pending.id}/officiels/verrou`,
      json('PUT', { retained: { arbitre: [], scoreur: [] } }),
    );
    expect(lock.status).toBe(409);
    expect((await body<{ error: { code: string } }>(lock)).error.code).toBe(
      'OFFICIALS_NOT_VALIDATED',
    );
    const { cli: both } = await loginOfficial(
      h,
      'both@x.fr',
      ['AF2_B'],
      ['officiel-admin'],
    );
    const answer = await both(
      `/api/events/${pending.id}/officiels/reponse`,
      json('PUT', { response: 'present', post: 'arbitre' }),
    );
    expect(answer.status).toBe(409);
    expect((await body<{ error: { code: string } }>(answer)).error.code).toBe(
      'OFFICIALS_NOT_VALIDATED',
    );
    const { cli: alone } = await loginOfficial(h, 'alone@x.fr', ['AF2_B']);
    expect(
      (
        await alone(
          `/api/events/${pending.id}/officiels/reponse`,
          json('PUT', { response: 'absent' }),
        )
      ).status,
    ).toBe(404);
  });
});

describe('volet validé, pas encore ouvert — réponse refusée', () => {
  it.each([{ response: 'present', post: 'arbitre' }, { response: 'absent' }])(
    'PUT …/reponse ($response) → 409 OFFICIALS_NOT_OPEN, rien d’enregistré',
    async (answer) => {
      const h = harness();
      const match = await h.events.create(
        {
          ...INPUT,
          type: 'match',
          startsAt: '2027-01-10T15:00',
          endsAt: '2027-01-10T17:00',
        },
        {
          requirement: {
            arbitre: { count: 1, minLevel: 1 },
            scoreur: { count: 0, minLevel: null },
          },
          validatedBy: 'seed-admin',
        },
        TEAM_INVITATION,
      );
      const { cli } = await loginOfficial(h, 'o@x.fr', ['AF2_B']);
      const res = await cli(
        `/api/events/${match.id}/officiels/reponse`,
        json('PUT', answer),
      );
      expect(res.status).toBe(409);
      expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
        'OFFICIALS_NOT_OPEN',
      );
      expect(h.db.officialResponses).toEqual([]);
    },
  );
});

describe('ouverture aux officiels à la validation et à la création (DF-010)', () => {
  const REQ = {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  } as const;
  const BOUNDS = 'Le délai d’ouverture va de 1 à 365 jours.';
  /** Within the default 15 days of the frozen clock below. */
  const SOON = {
    startsAt: '2027-01-05T15:00',
    endsAt: '2027-01-05T17:00',
  };
  type Harness = ReturnType<typeof harness>;
  type Refusal = { error: { code: string; message: string } };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const pendingMatch = (h: Harness, slot = FUTURE) =>
    h.events.create(
      { ...INPUT, ...slot, type: 'match' },
      { requirement: EMPTY_REQUIREMENT, validatedBy: null },
      TEAM_INVITATION,
    );
  const rowOf = (h: Harness, id: string) =>
    h.db.matchOfficials.find((r) => r.event_id === id);
  const besoin = (
    cli: Awaited<ReturnType<typeof loginAs>>,
    id: string,
    payload: object,
  ) => cli(`/api/events/${id}/officiels/besoin`, json('PUT', payload));
  const eventOf = async (res: Response) =>
    (await body<{ event: MatchEventDto }>(res)).event;

  it('validation loin de l’échéance : délai 15 gardé, pas ouvert, aucune notification', async () => {
    const h = harness();
    const m = await pendingMatch(h);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const res = await besoin(oa, m.id, { officials: REQ });
    expect(res.status).toBe(200);
    expect((await eventOf(res)).officialsOpening).toEqual({
      leadDays: 15,
      openAt: '2099-09-08T18:00',
      openedAt: null,
    });
    expect(openMock).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'échéance passée', slot: SOON, extra: {} },
    {
      name: 'ouverture immédiate',
      slot: FUTURE,
      extra: { officialsLeadDays: 0 },
    },
  ])(
    'validation, $name : ouvert dans la réponse, une notification sans l’appelant',
    async ({ slot, extra }) => {
      const h = harness();
      const m = await pendingMatch(h, slot);
      const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
      const res = await besoin(oa, m.id, { officials: REQ, ...extra });
      expect(res.status).toBe(200);
      const event = await eventOf(res);
      expect(event.officialsOpening!.openedAt).not.toBeNull();
      expect(openMock).toHaveBeenCalledTimes(1);
      const [, notified, teamName, caller] = openMock.mock.calls[0];
      expect(notified.officialsOpening!.openedAt).not.toBeNull();
      expect(teamName).toBe('U13');
      expect(caller).toBe(h.db.users.find((u) => u.email === 'oa@x.fr')?.id);
    },
  );

  it('avant l’ouverture, le délai change puis l’ouverture immédiate ouvre et notifie une fois ; ensuite le délai est ignoré', async () => {
    const h = harness();
    const m = await pendingMatch(h);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    await besoin(oa, m.id, { officials: REQ });

    const longer = await besoin(oa, m.id, {
      officials: REQ,
      officialsLeadDays: 30,
    });
    expect((await eventOf(longer)).officialsOpening!.leadDays).toBe(30);
    const kept = await besoin(oa, m.id, { officials: REQ });
    expect((await eventOf(kept)).officialsOpening!.leadDays).toBe(30);
    expect(openMock).not.toHaveBeenCalled();

    const now = await besoin(oa, m.id, {
      officials: REQ,
      officialsLeadDays: 0,
    });
    expect((await eventOf(now)).officialsOpening!.openedAt).not.toBeNull();
    expect(openMock).toHaveBeenCalledTimes(1);

    const next = { ...REQ, scoreur: { count: 1, minLevel: 1 } };
    const after = await besoin(oa, m.id, {
      officials: next,
      officialsLeadDays: 40,
    });
    expect(after.status).toBe(200);
    const event = await eventOf(after);
    expect(event.officials).toEqual(next);
    expect(event.officialsOpening!.leadDays).toBe(0);
    expect(openMock).toHaveBeenCalledTimes(1);
  });

  it('besoin validé vide : pas ouvert, puis complété après l’échéance : ouvert et notifié', async () => {
    const h = harness();
    const m = await pendingMatch(h, SOON);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    await besoin(oa, m.id, { officials: EMPTY_REQUIREMENT });
    expect(rowOf(h, m.id)?.opened_at).toBeNull();
    expect(openMock).not.toHaveBeenCalled();
    await besoin(oa, m.id, { officials: REQ });
    expect(rowOf(h, m.id)?.opened_at).not.toBeNull();
    expect(openMock).toHaveBeenCalledTimes(1);
  });

  it('délai hors bornes → 400 avec les bornes, rien d’écrit', async () => {
    const h = harness();
    const m = await pendingMatch(h);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    for (const officialsLeadDays of [-1, 366, 1.5, '15', null]) {
      const res = await besoin(oa, m.id, {
        officials: REQ,
        officialsLeadDays,
      });
      expect(res.status).toBe(400);
      expect((await body<Refusal>(res)).error.message).toBe(BOUNDS);
    }
    expect(rowOf(h, m.id)?.validated_at).toBeNull();
    expect(rowOf(h, m.id)?.open_lead_days).toBe(15);
  });

  it('coach ou bureau-admin : délai refusé (403), match créé avec 15 jours', async () => {
    const h = harness();
    const m = await pendingMatch(h);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    for (const cli of [coach, admin]) {
      expect(
        (await besoin(cli, m.id, { officials: REQ, officialsLeadDays: 0 }))
          .status,
      ).toBe(403);
      const refused = await cli(
        '/api/events',
        json('POST', {
          ...INPUT,
          ...SOON,
          type: 'match',
          officials: REQ,
          officialsLeadDays: 0,
        }),
      );
      expect(refused.status).toBe(403);
    }
    expect(rowOf(h, m.id)?.opened_at).toBeNull();
    const created = await coach(
      '/api/events',
      json('POST', { ...INPUT, ...SOON, type: 'match' }),
    );
    const { id, officialsOpening } = await eventOf(created);
    expect(officialsOpening).toBeNull();
    expect(rowOf(h, id)).toMatchObject({
      open_lead_days: 15,
      opened_at: null,
    });
    expect(openMock).not.toHaveBeenCalled();
  });

  it('réglage de l’ouverture absent de l’évènement servi sans le rôle officiel-admin', async () => {
    const h = harness();
    const m = await pendingMatch(h);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    await besoin(oa, m.id, { officials: REQ });
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const openingsSeenBy = async (cli: typeof coach) => {
      const list = await body<{ events: EventListItemDto[] }>(
        await cli('/api/events?from=2099-09-01&to=2099-09-30'),
      );
      const one = await body<EventListItemDto>(
        await cli(`/api/events/${m.id}`),
      );
      const written = await cli(
        `/api/events/${m.id}`,
        json('PUT', { ...INPUT, ...FUTURE, type: 'match' }),
      );
      return [list.events[0].event, one.event, await eventOf(written)].map(
        (e) => (e.type === 'match' ? e.officialsOpening : undefined),
      );
    };
    expect(await openingsSeenBy(coach)).toEqual([null, null, null]);
    const setting = {
      leadDays: 15,
      openAt: '2099-09-08T18:00',
      openedAt: null,
    };
    const admin = await loginAs(
      h,
      'both@x.fr',
      ['coach', 'officiel-admin'],
      ['t1'],
    );
    expect(await openingsSeenBy(admin)).toEqual([setting, setting, setting]);
  });

  const create = async (slot: typeof FUTURE, extra: object) => {
    const h = harness();
    const oa = await loginAs(h, 'b@x.fr', ['coach', 'officiel-admin'], ['t1']);
    const res = await oa(
      '/api/events',
      json('POST', {
        ...INPUT,
        ...slot,
        type: 'match',
        officials: REQ,
        ...extra,
      }),
    );
    return { h, oa, res };
  };

  it.each([
    { name: 'sans délai (15 par défaut)', extra: {}, leadDays: 15 },
    { name: 'délai 30', extra: { officialsLeadDays: 30 }, leadDays: 30 },
  ])(
    'création loin de l’échéance, $name : pas ouvert, aucune notification',
    async ({ extra, leadDays }) => {
      const { res } = await create(FUTURE, extra);
      expect(res.status).toBe(201);
      expect((await eventOf(res)).officialsOpening).toMatchObject({
        leadDays,
        openedAt: null,
      });
      expect(openMock).not.toHaveBeenCalled();
      expect(pendingMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    { name: 'échéance passée', slot: SOON, extra: {} },
    {
      name: 'ouverture immédiate',
      slot: FUTURE,
      extra: { officialsLeadDays: 0 },
    },
  ])(
    'création, $name : ouvert dans la réponse, une notification sans l’appelant',
    async ({ slot, extra }) => {
      const { h, res } = await create(slot, extra);
      expect(res.status).toBe(201);
      expect((await eventOf(res)).officialsOpening!.openedAt).not.toBeNull();
      expect(openMock).toHaveBeenCalledTimes(1);
      expect(openMock.mock.calls[0][3]).toBe(
        h.db.users.find((u) => u.email === 'b@x.fr')?.id,
      );
    },
  );

  it('création : délai hors bornes, sans officials ou hors match → 400 ; PUT /events/:id aussi', async () => {
    const { h, oa, res } = await create(FUTURE, { officialsLeadDays: 366 });
    expect(res.status).toBe(400);
    expect((await body<Refusal>(res)).error.message).toBe(BOUNDS);
    for (const payload of [
      { ...INPUT, type: 'match', officialsLeadDays: 3 },
      { ...INPUT, officialsLeadDays: 3 },
    ])
      expect((await oa('/api/events', json('POST', payload))).status).toBe(400);
    expect(h.db.events).toHaveLength(0);
    const m = await pendingMatch(h);
    const update = await oa(
      `/api/events/${m.id}`,
      json('PUT', {
        ...INPUT,
        ...FUTURE,
        type: 'match',
        officialsLeadDays: 3,
      }),
    );
    expect(update.status).toBe(400);
  });
});

describe('besoin validé vide — verrou refusé, déverrouillage permis', () => {
  const EMPTY_LOCK = { retained: { arbitre: [], scoreur: [] } };
  const createEmptyMatch = (h: ReturnType<typeof harness>) =>
    h.events.create(
      {
        ...INPUT,
        type: 'match',
        startsAt: '2027-01-10T15:00',
        endsAt: '2027-01-10T17:00',
      },
      validated(EMPTY_REQUIREMENT),
      TEAM_INVITATION,
    );

  it('PUT …/verrou → 409 NO_OFFICIALS_REQUIRED, match toujours déverrouillé', async () => {
    const h = harness();
    const m = await createEmptyMatch(h);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const lock = await oa(
      `/api/events/${m.id}/officiels/verrou`,
      json('PUT', EMPTY_LOCK),
    );
    expect(lock.status).toBe(409);
    expect((await body<{ error: { code: string } }>(lock)).error.code).toBe(
      'NO_OFFICIALS_REQUIRED',
    );
    const detail = await body<{ officials: { locked: boolean } }>(
      await oa(`/api/events/${m.id}/officiels`),
    );
    expect(detail.officials.locked).toBe(false);
  });

  it('DELETE …/verrou reste permis sur un match déjà verrouillé au besoin vide', async () => {
    const h = harness();
    const m = await createEmptyMatch(h);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    await new OfficialResponseRepository(h.db as never).lock(m.id, {
      arbitre: [],
      scoreur: [],
    });
    const unlock = await oa(`/api/events/${m.id}/officiels/verrou`, {
      method: 'DELETE',
    });
    expect(unlock.status).toBe(200);
    expect(
      (await body<{ officials: { locked: boolean } }>(unlock)).officials.locked,
    ).toBe(false);
  });
});

describe('PUT …/verrou : réponse donnée entre la lecture et l’écriture', () => {
  async function lockAfter(answer: MyResponseDto | Error) {
    const h = harness();
    const m = await h.events.create(
      { ...INPUT, type: 'match', ...FUTURE },
      validated(REQ),
      TEAM_INVITATION,
    );
    const a = await loginOfficial(h, 'a@x.fr', ['AF1']);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const original = OfficialResponseRepository.prototype.lock;
    const spy = vi
      .spyOn(OfficialResponseRepository.prototype, 'lock')
      .mockImplementationOnce(async function (
        this: OfficialResponseRepository,
        ...args: Parameters<OfficialResponseRepository['lock']>
      ) {
        if (answer instanceof Error) throw answer;
        await this.upsert(m.id, a.id, answer);
        return original.apply(this, args);
      });
    try {
      return await oa(
        `/api/events/${m.id}/officiels/verrou`,
        json('PUT', { retained: { arbitre: [a.id], scoreur: [] } }),
      );
    } finally {
      spy.mockRestore();
    }
  }

  it.each<[string, MyResponseDto]>([
    ['Absent', { response: 'absent' }],
    ['Présent sur l’autre poste', { response: 'present', post: 'scoreur' }],
  ])('%s → 400 VALIDATION_ERROR', async (_, answer) => {
    const res = await lockAfter(answer);
    expect(res.status).toBe(400);
    expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('une autre erreur d’écriture reste une 500', async () => {
    const res = await lockAfter(new Error('D1 indisponible'));
    expect(res.status).toBe(500);
  });
});

describe('diplômes périmés', () => {
  const ONE_UMPIRE = {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  };
  const FUTURE_WINDOW = '/api/events?from=2099-09-01&to=2099-09-30';

  it('un officiel dont le seul diplôme arbitre est périmé ne voit plus le match, 403 NOT_ELIGIBLE s’il répond, n’est plus candidat ni retenable au verrouillage ; une date manquante reste éligible', async () => {
    const h = harness();
    h.db.setValidityYears('AF1', 2);
    const m = await h.events.create(
      { ...INPUT, type: 'match', ...FUTURE },
      validated(ONE_UMPIRE),
      TEAM_INVITATION,
    );
    openToOfficials(h, m.id);
    const a = await loginOfficial(h, 'a@x.fr', []);
    await h.users.replaceDiplomas(a.id, [
      { code: 'AF1', obtainedAt: '2000-01-01' },
    ]);
    const b = await loginOfficial(h, 'b@x.fr', ['AF1']);
    const oa = await loginAs(h, 'oa@x.fr', ['officiel-admin']);
    const listed = async (cli: typeof a.cli) =>
      (
        await body<{ events: EventListItemDto[] }>(await cli(FUTURE_WINDOW))
      ).events.map((i) => i.event.id);
    const candidates = async () =>
      (
        await body<{
          officials: { admin: NonNullable<MatchOfficialsDetailDto['admin']> };
        }>(await oa(`/api/events/${m.id}/officiels`))
      ).officials.admin.candidates;

    expect(await listed(a.cli)).toEqual([]);
    expect((await a.cli(`/api/events/${m.id}`)).status).toBe(404);
    expect(await listed(b.cli)).toEqual([m.id]);
    expect((await candidates()).map((c) => c.userId)).toEqual([b.id]);

    // A answered present while the diploma was still valid: the match stays
    // visible, but a present answer is refused and A no longer counts.
    h.db.officialResponses.push({
      event_id: m.id,
      user_id: a.id,
      post: 'arbitre',
      response: 'present',
      retained: 0,
      updated_at: '',
    });
    const refused = await a.cli(
      `/api/events/${m.id}/officiels/reponse`,
      json('PUT', { response: 'present', post: 'arbitre' }),
    );
    expect(refused.status).toBe(403);
    expect((await body<{ error: { code: string } }>(refused)).error.code).toBe(
      'NOT_ELIGIBLE',
    );
    const withA = await candidates();
    expect(withA.find((c) => c.userId === a.id)).toMatchObject({
      diplomas: [],
      eligiblePosts: [],
    });
    expect(withA.find((c) => c.userId === b.id)).toMatchObject({
      diplomas: ['AF1'],
      eligiblePosts: ['arbitre'],
    });
    const detail = await body<{ officials: MatchOfficialsDetailDto }>(
      await oa(`/api/events/${m.id}/officiels`),
    );
    expect(detail.officials.counts.arbitre.present).toBe(0);

    // Present but no longer eligible: A cannot be retained at lock.
    const lock = await oa(
      `/api/events/${m.id}/officiels/verrou`,
      json('PUT', { retained: { arbitre: [a.id], scoreur: [] } }),
    );
    expect(lock.status).toBe(400);
    expect((await body<{ error: { code: string } }>(lock)).error.code).toBe(
      'VALIDATION_ERROR',
    );
    expect(h.db.matchOfficials.find((r) => r.event_id === m.id)).toMatchObject({
      locked_at: null,
    });
  });

  it('/auth/me expose les diplômes effectifs (périmé exclu)', async () => {
    const h = harness();
    const { cli, id } = await loginOfficial(h, 'o@x.fr', []);
    await h.users.replaceDiplomas(id, [
      { code: 'UC_REGLE', obtainedAt: '2000-01-01' },
      { code: 'SF1', obtainedAt: null },
    ]);
    const { user } = await body<{ user: { diplomas: DiplomaCode[] } }>(
      await cli('/api/auth/me'),
    );
    expect(user.diplomas).toEqual(['SF1']);
  });
});

describe('marqueur privé — POST / PUT /events (DF-014, DT-051)', () => {
  type Res = { event: { id: string; isPrivate: boolean } };

  it('POST sans isPrivate crée un événement public ; avec isPrivate: true un événement privé', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const pub = await body<Res>(
      await admin('/api/events', json('POST', INPUT)),
    );
    expect(pub.event.isPrivate).toBe(false);
    expect(h.db.events.find((r) => r.id === pub.event.id)?.is_private).toBe(0);
    const priv = await body<Res>(
      await admin('/api/events', json('POST', { ...INPUT, isPrivate: true })),
    );
    expect(priv.event.isPrivate).toBe(true);
    expect(h.db.events.find((r) => r.id === priv.event.id)?.is_private).toBe(1);
  });

  it('PUT sans isPrivate conserve la valeur existante (jamais rendu public en silence)', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const created = await body<Res>(
      await admin('/api/events', json('POST', { ...INPUT, isPrivate: true })),
    );
    const res = await admin(
      `/api/events/${created.event.id}`,
      json('PUT', { ...INPUT, title: 'Modifié' }),
    );
    expect(res.status).toBe(200);
    expect((await body<Res>(res)).event.isPrivate).toBe(true);
  });

  it('PUT avec isPrivate: false rend public ; isPrivate non booléen → 400 VALIDATION_ERROR', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const created = await body<Res>(
      await admin('/api/events', json('POST', { ...INPUT, isPrivate: true })),
    );
    const url = `/api/events/${created.event.id}`;
    const made = await admin(url, json('PUT', { ...INPUT, isPrivate: false }));
    expect(made.status).toBe(200);
    expect((await body<Res>(made)).event.isPrivate).toBe(false);
    for (const bad of ['true', 1, null]) {
      const res = await admin(url, json('PUT', { ...INPUT, isPrivate: bad }));
      expect(res.status).toBe(400);
      expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
        'VALIDATION_ERROR',
      );
    }
    const post = await admin(
      '/api/events',
      json('POST', { ...INPUT, isPrivate: 'oui' }),
    );
    expect(post.status).toBe(400);
  });

  it('un match verrouillé accepte le changement de isPrivate seul', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const match: EventInput = {
      ...INPUT,
      type: 'match',
      startsAt: '2026-09-26T13:00',
      endsAt: '2026-09-26T15:00',
    };
    const m = await h.events.create(match, validated(REQ), TEAM_INVITATION);
    h.db.matchOfficials.find((r) => r.event_id === m.id)!.locked_at =
      '2026-09-22T16:42:00.000Z';
    const res = await admin(
      `/api/events/${m.id}`,
      json('PUT', { ...match, isPrivate: true }),
    );
    expect(res.status).toBe(200);
    expect((await body<Res>(res)).event.isPrivate).toBe(true);
  });
});

describe('POST /events/series', () => {
  const SERIES = {
    ...INPUT,
    startsAt: '2099-09-02T18:00',
    endsAt: '2099-09-02T19:30',
    weekdays: [3],
    until: '2099-09-16',
  };
  const post = (
    cli: ReturnType<ReturnType<typeof harness>['client']>,
    b: unknown,
  ) => cli('/api/events/series', json('POST', b));

  it('crée toutes les séances, reliées par la même série', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await post(cli, SERIES);
    expect(res.status).toBe(201);
    const { series } = await body<{
      series: { seriesId: string; count: number };
    }>(res);
    expect(series).toEqual({
      seriesId: series.seriesId,
      count: 3,
      firstStartsAt: '2099-09-02T18:00',
      lastStartsAt: '2099-09-16T18:00',
    });
    expect(h.db.events.map((e) => e.starts_at)).toEqual([
      '2099-09-02T18:00',
      '2099-09-09T18:00',
      '2099-09-16T18:00',
    ]);
    expect(h.db.events.every((e) => e.series_id === series.seriesId)).toBe(
      true,
    );
  });

  it('ne notifie personne', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    await post(cli, SERIES);
    expect(pendingMock).not.toHaveBeenCalled();
    expect(openMock).not.toHaveBeenCalled();
  });

  it('écrit 367 séances en une seule instruction', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const prepare = vi.spyOn(h.db, 'prepare');
    const res = await post(cli, {
      ...SERIES,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      until: seriesUntilMax('2099-09-02'),
    });
    expect(res.status).toBe(201);
    expect(h.db.events).toHaveLength(367);
    const inserts = prepare.mock.calls.filter(([sql]) =>
      sql.startsWith('INSERT INTO events'),
    );
    expect(inserts).toHaveLength(1);
  });

  it.each([
    ['un match', { type: 'match' }],
    ['des officiels', { officials: EMPTY_REQUIREMENT }],
    ['aucun jour', { weekdays: [] }],
    ['un jour hors bornes', { weekdays: [7] }],
    ['un jour non entier', { weekdays: [1.5] }],
    ['des jours qui ne sont pas une liste', { weekdays: 3 }],
    ['une fin invalide', { until: '2099-02-30' }],
    ['une fin absente', { until: undefined }],
    ['une fin au-delà du plafond', { until: '2100-09-04' }],
    ['aucune séance calculée', { weekdays: [1], until: '2099-09-03' }],
    ['une fin avant le début', { until: '2099-09-01' }],
    ['des horaires incohérents', { endsAt: '2099-09-02T17:00' }],
  ])('refuse %s sans rien écrire', async (_label, override) => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await post(cli, { ...SERIES, ...override });
    expect(res.status).toBe(400);
    expect(h.db.events).toHaveLength(0);
  });

  it('refuse une série convoquée tout de suite sans rien écrire', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await post(cli, { ...SERIES, inviteLeadDays: 0 });
    expect(res.status).toBe(400);
    const { error } = await body<{ error: { code: string; message: string } }>(
      res,
    );
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Une série se convoque de 1 à 365 jours avant.');
    expect(h.db.events).toHaveLength(0);
  });

  it('crée une série convoquée 1 jour avant', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await post(cli, { ...SERIES, inviteLeadDays: 1 });
    expect(res.status).toBe(201);
    expect(h.db.events.every((e) => e.invite_lead_days === 1)).toBe(true);
  });

  it('POST /events accepte toujours une convocation tout de suite', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await cli(
      '/api/events',
      json('POST', { ...INPUT, inviteLeadDays: 0 }),
    );
    expect(res.status).toBe(201);
  });

  it('accepte une fin exactement au plafond', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await post(cli, {
      ...SERIES,
      until: seriesUntilMax('2099-09-02'),
    });
    expect(res.status).toBe(201);
  });

  it('refuse une équipe hors périmètre', async () => {
    const h = harness();
    const cli = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const res = await post(cli, { ...SERIES, teamId: 't2' });
    expect(res.status).toBe(403);
    expect(h.db.events).toHaveLength(0);
  });

  it('répond 404 pour une équipe inexistante', async () => {
    const h = harness();
    const cli = await loginAs(h, 'b@x.fr', ['bureau-admin']);
    const res = await post(cli, { ...SERIES, teamId: 'absente' });
    expect(res.status).toBe(404);
  });
});

describe('/events/:id/suivantes', () => {
  const SESSION = {
    ...INPUT,
    startsAt: '2099-09-02T18:00',
    endsAt: '2099-09-02T19:30',
  };

  /** A coach of t1 and three Wednesdays: returns the sessions in date order. */
  async function series(h: ReturnType<typeof harness>) {
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    await coach(
      '/api/events/series',
      json('POST', { ...SESSION, weekdays: [3], until: '2099-09-16' }),
    );
    return { coach, sessions: [...h.db.events] };
  }

  const CHANGES = {
    ...SESSION,
    title: 'Nouvelle',
    startsAt: '2099-09-09T18:30',
    endsAt: '2099-09-09T20:00',
    location: 'Gymnase',
    isPrivate: false,
  };

  const CALLS: [string, (id: string) => [string, RequestInit?]][] = [
    ['GET', (id) => [`/api/events/${id}/suivantes`]],
    ['PUT', (id) => [`/api/events/${id}/suivantes`, json('PUT', CHANGES)]],
    ['DELETE', (id) => [`/api/events/${id}/suivantes`, { method: 'DELETE' }]],
  ];

  it.each(CALLS)(
    '%s : même 404 pour un évènement inexistant ou hors périmètre',
    async (_method, call) => {
      const h = harness();
      const { sessions } = await series(h);
      const other = await loginAs(h, 'd@x.fr', ['coach'], ['t2']);
      const official = await loginAs(h, 'o@x.fr', ['officiel']);

      const missing = await other(...call('absent'));
      const outOfScope = await other(...call(sessions[1].id));
      const notEditor = await official(...call(sessions[1].id));

      expect(missing.status).toBe(404);
      expect(outOfScope.status).toBe(404);
      expect(notEditor.status).toBe(404);
      expect(await outOfScope.json()).toEqual(await missing.json());
      expect(h.db.events).toHaveLength(3);
    },
  );

  it.each(CALLS)(
    '%s : 409 NOT_IN_SERIES sur un évènement sans série',
    async (_method, call) => {
      const h = harness();
      const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
      const created = await coach('/api/events', json('POST', SESSION));
      const { event } = await body<{ event: { id: string } }>(created);

      const res = await coach(...call(event.id));

      expect(res.status).toBe(409);
      expect((await body<{ error: { code: string } }>(res)).error.code).toBe(
        'NOT_IN_SERIES',
      );
    },
  );

  it('GET résume les séances concernées', async () => {
    const h = harness();
    const { coach, sessions } = await series(h);
    const res = await coach(`/api/events/${sessions[1].id}/suivantes`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      count: 2,
      firstStartsAt: '2099-09-09T18:00',
      lastStartsAt: '2099-09-16T18:00',
      hasStatuses: false,
    });
  });

  it('PUT modifie la séance et les suivantes, sans toucher aux précédentes', async () => {
    const h = harness();
    const { coach, sessions } = await series(h);
    const res = await coach(
      `/api/events/${sessions[1].id}/suivantes`,
      json('PUT', CHANGES),
    );
    expect(res.status).toBe(200);
    const payload = await body<{
      count: number;
      event: { startsAt: string; location: string };
    }>(res);
    expect(payload.count).toBe(2);
    expect(payload.event).toMatchObject({
      startsAt: '2099-09-09T18:30',
      location: 'Gymnase',
    });
    expect(h.db.events.map((e) => [e.starts_at, e.location])).toEqual([
      ['2099-09-02T18:00', null],
      ['2099-09-09T18:30', 'Gymnase'],
      ['2099-09-16T18:30', 'Gymnase'],
    ]);
  });

  it.each([
    ['une autre équipe', { teamId: 't2' }],
    ['un autre type', { type: 'match' }],
    [
      'une autre date',
      { startsAt: '2099-09-10T18:30', endsAt: '2099-09-10T20:00' },
    ],
    ['sans booléen privé', { isPrivate: undefined }],
    ['des officiels', { officials: EMPTY_REQUIREMENT }],
    ['des horaires incohérents', { endsAt: '2099-09-09T17:00' }],
  ])('PUT refuse %s', async (_label, override) => {
    const h = harness();
    const { coach, sessions } = await series(h);
    const res = await coach(
      `/api/events/${sessions[1].id}/suivantes`,
      json('PUT', { ...CHANGES, ...override }),
    );
    expect(res.status).toBe(400);
    expect(h.db.events.every((e) => e.location === null)).toBe(true);
  });

  it('PUT refuse une convocation tout de suite et ne change rien', async () => {
    const h = harness();
    const { coach, sessions } = await series(h);
    const res = await coach(
      `/api/events/${sessions[1].id}/suivantes`,
      json('PUT', { ...CHANGES, inviteLeadDays: 0 }),
    );
    expect(res.status).toBe(400);
    const { error } = await body<{ error: { code: string; message: string } }>(
      res,
    );
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Une série se convoque de 1 à 365 jours avant.');
    expect(h.db.events.every((e) => e.location === null)).toBe(true);
  });

  it('PUT répond 404 si la séance disparaît pendant l’écriture', async () => {
    const h = harness();
    const { coach, sessions } = await series(h);
    const batch = h.db.batch.bind(h.db);
    const spy = vi
      .spyOn(h.db, 'batch')
      .mockImplementation(async (statements) => {
        const results = await batch(statements);
        h.db.events.splice(1, 1);
        return results;
      });
    const res = await coach(
      `/api/events/${sessions[1].id}/suivantes`,
      json('PUT', CHANGES),
    );
    spy.mockRestore();
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({
      error: { code: 'EVENT_NOT_FOUND' },
    });
  });

  it('DELETE retire la séance et les suivantes, garde les précédentes', async () => {
    const h = harness();
    const { coach, sessions } = await series(h);
    const res = await coach(`/api/events/${sessions[1].id}/suivantes`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 2 });
    expect(h.db.events.map((e) => e.starts_at)).toEqual(['2099-09-02T18:00']);
  });

  describe('modifier une seule séance avec PUT /events/:id', () => {
    it('la garde dans la série quand seule la date change', async () => {
      const h = harness();
      const { coach, sessions } = await series(h);
      const res = await coach(
        `/api/events/${sessions[1].id}`,
        json('PUT', {
          ...SESSION,
          startsAt: '2099-09-10T18:00',
          endsAt: '2099-09-10T19:30',
        }),
      );
      expect(res.status).toBe(200);
      expect(
        (await body<{ event: { seriesId: string | null } }>(res)).event
          .seriesId,
      ).toBe(sessions[1].series_id);
    });

    it('la sort de la série quand l’équipe change', async () => {
      const h = harness();
      const { sessions } = await series(h);
      const bureau = await loginAs(h, 'b@x.fr', ['bureau-admin']);
      const res = await bureau(
        `/api/events/${sessions[1].id}`,
        json('PUT', {
          ...SESSION,
          teamId: 't2',
          startsAt: '2099-09-09T18:00',
          endsAt: '2099-09-09T19:30',
        }),
      );
      expect(
        (await body<{ event: { seriesId: string | null } }>(res)).event
          .seriesId,
      ).toBeNull();
    });

    it('la sort de la série quand elle passe en match, avec la proposition d’officiels', async () => {
      const h = harness();
      const { coach, sessions } = await series(h);
      const res = await coach(
        `/api/events/${sessions[1].id}`,
        json('PUT', {
          ...SESSION,
          type: 'match',
          startsAt: '2099-09-09T18:00',
          endsAt: '2099-09-09T19:30',
        }),
      );
      const { event } = await body<{
        event: { seriesId: string | null; officialsValidatedAt: string | null };
      }>(res);
      expect(event.seriesId).toBeNull();
      expect(event.officialsValidatedAt).toBeNull();
      expect(pendingMock).toHaveBeenCalledTimes(1);
    });

    it('une seule séance supprimée laisse les autres', async () => {
      const h = harness();
      const { coach, sessions } = await series(h);
      const res = await coach(`/api/events/${sessions[1].id}`, {
        method: 'DELETE',
      });
      expect(res.status).toBe(204);
      expect(h.db.events.map((e) => e.id)).toEqual([
        sessions[0].id,
        sessions[2].id,
      ]);
    });
  });
});

describe('évènements ouverts aux joueurs et aux parents (lecture seule)', () => {
  /** A match (validated officials facet) and a private training of t1, plus a training of t2. */
  async function seedTeamEvents(h: ReturnType<typeof harness>) {
    const match = await h.events.create(
      {
        ...INPUT,
        teamId: 't1',
        type: 'match',
        startsAt: '2099-09-26T13:00',
        endsAt: '2099-09-26T15:00',
      },
      validated(REQ),
      TEAM_INVITATION,
    );
    const training = await h.events.create(
      { ...INPUT, teamId: 't1', isPrivate: true, ...FUTURE },
      null,
      TEAM_INVITATION,
    );
    const other = await h.events.create(
      { ...INPUT, teamId: 't2', ...FUTURE },
      null,
      TEAM_INVITATION,
    );
    return { match, training, other };
  }
  const WINDOW_2099 = '/api/events?from=2099-09-01&to=2099-09-30';

  async function loginPlayer(h: ReturnType<typeof harness>, teamId = 't1') {
    const cli = await loginAs(h, 'j@x.fr', ['joueur']);
    const id = h.db.users.find((u) => u.email === 'j@x.fr')?.id ?? '';
    h.db.userPlayedTeams.push({ user_id: id, team_id: teamId });
    return cli;
  }

  it('un joueur voit les évènements de son équipe, privés compris, non éditables, sans officiels', async () => {
    const h = harness();
    const { match, training } = await seedTeamEvents(h);
    const player = await loginPlayer(h);
    const res = await body<{ events: EventListItemDto[] }>(
      await player(WINDOW_2099),
    );
    expect(res.events.map((i) => i.event.id).sort()).toEqual(
      [match.id, training.id].sort(),
    );
    for (const item of res.events) {
      expect(item.editable).toBe(false);
      expect(item.officials).toBeNull();
    }
  });

  it('le résumé des présences : sans onglet ni droit, rien ; le coach de l’équipe a l’onglet', async () => {
    const h = harness();
    const { training } = await seedTeamEvents(h);
    h.db.events
      .filter((e) => e.id === training.id)
      .forEach((e) => {
        e.launched_at = '2099-09-20T18:00';
      });
    const player = await loginPlayer(h);
    h.db.eventInvitees.push({
      event_id: training.id,
      user_id: h.db.users.find((u) => u.email === 'j@x.fr')?.id ?? '',
      status: 'present',
      set_by_coach: 0,
      updated_at: '',
    });
    const seen = await body<{ events: EventListItemDto[] }>(
      await player(WINDOW_2099),
    );
    const byId = new Map(seen.events.map((i) => [i.event.id, i.attendance]));
    expect(byId.get(training.id)).toMatchObject({
      tab: true,
      answers: [{ status: 'present', canAnswer: true }],
      hasStatuses: false,
    });
    expect([...byId.values()].filter((a) => a === null)).toHaveLength(1);

    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t1']);
    const one = await body<EventListItemDto>(
      await coach(`/api/events/${training.id}`),
    );
    expect(one.attendance).toEqual({
      tab: true,
      answers: [],
      hasStatuses: true,
    });
  });

  it('un parent sans rôle d’un enfant joueur lit les évènements de l’équipe de l’enfant', async () => {
    const h = harness();
    const { match, other } = await seedTeamEvents(h);
    const parent = await loginAs(h, 'p@x.fr', []);
    const parentId = h.db.users.find((u) => u.email === 'p@x.fr')?.id ?? '';
    await seedAccount(h.db, {
      id: 'kid',
      email: null,
      birthDate: yearsAgo(10),
      roles: ['joueur'],
    });
    seedLink(h.db, 'kid', parentId);
    h.db.userPlayedTeams.push({ user_id: 'kid', team_id: 't1' });
    const res = await body<{ events: EventListItemDto[] }>(
      await parent(WINDOW_2099),
    );
    const ids = res.events.map((i) => i.event.id);
    expect(ids).toContain(match.id);
    expect(ids).not.toContain(other.id);
    const item = res.events.find((i) => i.event.id === match.id);
    expect(item?.editable).toBe(false);
    expect(item?.officials).toBeNull();
    const one = await body<EventListItemDto>(
      await parent(`/api/events/${match.id}`),
    );
    expect(one.officials).toBeNull();
    expect((await parent(`/api/events/${other.id}`)).status).toBe(404);
  });

  it('un compte sans rôle ni enfant joueur ne lit rien', async () => {
    const h = harness();
    const { match } = await seedTeamEvents(h);
    const nobody = await loginAs(h, 'n@x.fr', []);
    expect(await body(await nobody(WINDOW_2099))).toEqual({ events: [] });
    const res = await nobody(`/api/events/${match.id}`);
    expect(res.status).toBe(404);
    expect(await body(res)).toMatchObject({
      error: { code: 'EVENT_NOT_FOUND' },
    });
  });

  it('un joueur ne crée, ne modifie ni ne supprime', async () => {
    const h = harness();
    const { training } = await seedTeamEvents(h);
    const player = await loginPlayer(h);
    const created = await player(
      '/api/events',
      json('POST', { ...INPUT, ...FUTURE }),
    );
    expect(created.status).toBe(403);
    expect(await body(created)).toMatchObject({
      error: { code: 'TEAM_FORBIDDEN' },
    });
    expect(
      (
        await player(
          `/api/events/${training.id}`,
          json('PUT', { ...INPUT, ...FUTURE, isPrivate: false }),
        )
      ).status,
    ).toBe(404);
    expect(
      (await player(`/api/events/${training.id}`, { method: 'DELETE' })).status,
    ).toBe(404);
  });

  it('un joueur reçoit 404 sur les officiels d’un match de son équipe', async () => {
    const h = harness();
    const { match } = await seedTeamEvents(h);
    const player = await loginPlayer(h);
    const res = await player(`/api/events/${match.id}/officiels`);
    expect(res.status).toBe(404);
    expect(await body(res)).toMatchObject({
      error: { code: 'EVENT_NOT_FOUND' },
    });
  });

  it('un joueur aussi officiel éligible voit les officiels du match de son équipe', async () => {
    const h = harness();
    const { match } = await seedTeamEvents(h);
    const { cli, id } = await loginOfficial(
      h,
      'jo@x.fr',
      ['AF2_B'],
      ['joueur'],
    );
    h.db.userPlayedTeams.push({ user_id: id, team_id: 't1' });
    const item = await body<EventListItemDto>(
      await cli(`/api/events/${match.id}`),
    );
    expect(item.officials?.validated).toBe(true);
    expect((await cli(`/api/events/${match.id}/officiels`)).status).toBe(200);
  });

  it('le filtre teamId d’un joueur accepte son équipe et refuse les autres', async () => {
    const h = harness();
    await seedTeamEvents(h);
    const player = await loginPlayer(h);
    expect((await player(`${WINDOW_2099}&teamId=t1`)).status).toBe(200);
    expect((await player(`${WINDOW_2099}&teamId=t2`)).status).toBe(403);
  });

  it('/events/teams rend les équipes jouées, non éditables', async () => {
    const h = harness();
    const player = await loginPlayer(h);
    const res = await body<{
      teams: { id: string; editable: boolean; coached: boolean }[];
    }>(await player('/api/events/teams'));
    expect(res.teams.map((t) => [t.id, t.editable, t.coached])).toEqual([
      ['t1', false, false],
    ]);
  });

  it('/events/teams : coached = coach de l’équipe, pas bureau-admin', async () => {
    const h = harness();
    const admin = await loginAs(h, 'a@x.fr', ['bureau-admin']);
    const coach = await loginAs(h, 'c@x.fr', ['coach'], ['t2']);
    const get = async (cli: typeof admin) =>
      (
        await body<{ teams: { id: string; coached: boolean }[] }>(
          await cli('/api/events/teams'),
        )
      ).teams.map((t) => [t.id, t.coached]);
    expect(await get(admin)).toEqual([
      ['t3', false],
      ['t1', false],
      ['t2', false],
    ]);
    expect(await get(coach)).toEqual([['t2', true]]);
  });
});
