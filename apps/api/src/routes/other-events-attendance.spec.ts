/**
 * « Autre » events — who reads names and who manages the guests, through the
 * real app on the real statements (`sqliteHarness`).
 */
import type {
  AttendancePlayerDto,
  AttendanceResponse,
  Role,
} from '@pumas/shared-contracts';
import { AttendanceRepository } from '../attendance/attendance-repository';
import { asD1 } from '../testing/sqlite-d1';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const NOW = '2027-01-12T10:00:00Z';
const STARTS_AT = '2027-01-30T10:00';

let h: SqliteHarness;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  h = await sqliteHarness();
  h.seed.team('t-u11', 'U11');
  h.seed.team('t-u13', 'U13');
  h.seed.team('t-u15', 'U15');
  const account = (
    id: string,
    roles: Role[],
    extra: { played?: string[]; coached?: string[] } = {},
  ) => {
    h.seed.account({ id, roles, firstName: id, ...extra });
    h.seed.subscription(id);
  };
  account('bureau', ['bureau-admin']);
  account('coach-all', ['coach'], { coached: ['t-u11', 't-u13'] });
  account('coach13', ['coach'], { coached: ['t-u13'] });
  account('coach-out', ['coach'], { coached: ['t-u15'] });
  account('p11', ['joueur'], { played: ['t-u11'] });
  account('p13', ['joueur'], { played: ['t-u13'] });
  account('both', ['joueur'], { played: ['t-u11', 't-u13'] });
  account('ref', ['officiel']);
  account('ref11', ['joueur', 'officiel'], { played: ['t-u11'] });
  h.db.exec(`
    CREATE TABLE sent (user_id TEXT, payload TEXT);
    CREATE TRIGGER keep_sent AFTER INSERT ON push_outbox BEGIN
      INSERT INTO sent VALUES (NEW.user_id, NEW.payload);
    END;`);
});

afterEach(async () => {
  await h.flush();
  h.db.close();
  vi.useRealTimers();
});

function seed(over: Partial<Parameters<typeof h.seed.event>[0]> = {}): void {
  h.seed.event({
    id: 'e1',
    teams: ['t-u11', 't-u13'],
    startsAt: STARTS_AT,
    leadDays: 30,
    launchedAt: '2027-01-01T10:00',
    ...over,
  });
}

async function call(as: string, path: string, method = 'GET', body?: unknown) {
  await h.loginAs(as);
  const res = await h.request(path, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await h.flush();
  return res;
}

async function read(res: Response): Promise<AttendanceResponse> {
  expect(res.status).toBe(200);
  return (await res.json()) as AttendanceResponse;
}

const presences = async (as: string) =>
  read(await call(as, '/api/events/e1/presences'));

const invite = (
  as: string,
  mode: 'team' | 'selection',
  inviteeIds: string[] = [],
) => call(as, '/api/events/e1/presences/invites', 'PUT', { mode, inviteeIds });

const setStatus = (as: string, userId: string, status: string | null) =>
  call(as, `/api/events/e1/presences/${userId}`, 'PUT', { status });

/** `user` -> `teams|roles` of each invitee served. */
const served = (response: AttendanceResponse) =>
  Object.fromEntries(
    response.attendance.invitees.map((i) => [
      i.userId,
      `${i.teamIds?.join(',') ?? ''}|${i.roles?.join(',') ?? ''}`,
    ]),
  );

const teamsOf = (players: readonly AttendancePlayerDto[] | undefined) =>
  Object.fromEntries(
    (players ?? []).map((p) => [p.userId, p.teamIds?.join(',')]),
  );

const modes = () =>
  h.db
    .prepare(
      `SELECT team_id, invitees_mode FROM event_teams WHERE event_id = 'e1' ORDER BY team_id`,
    )
    .all()
    .map((r) => `${r['team_id']}:${r['invitees_mode']}`);

const rows = () =>
  h.db
    .prepare(
      `SELECT user_id, as_player, status FROM event_invitees WHERE event_id = 'e1' ORDER BY user_id`,
    )
    .all()
    .map((r) => `${r['user_id']}:${r['as_player']}:${r['status'] ?? '-'}`);

const sent = () =>
  h.db
    .prepare('SELECT user_id, payload FROM sent ORDER BY user_id')
    .all()
    .map(
      (r) =>
        `${r['user_id']}:${(JSON.parse(r['payload'] as string) as { type: string }).type}`,
    );

describe('lire les présences d’un « Autre »', () => {
  it.each(['bureau', 'coach-all'])(
    '%s lit tous les invités, avec leurs équipes',
    async (who) => {
      seed();

      const response = await presences(who);

      expect(served(response)).toEqual({
        both: 't-u11,t-u13|',
        p11: 't-u11|',
        p13: 't-u13|',
        ref11: 't-u11|',
      });
      expect(response.attendance.coach?.managedTeamIds).toBeUndefined();
      expect(teamsOf(response.attendance.coach?.teamPlayers)).toEqual({
        both: 't-u11,t-u13',
        p11: 't-u11',
        p13: 't-u13',
        ref11: 't-u11',
      });
      expect(response.summary?.tab).toBe(true);
    },
  );

  it('les invités par rôle y sont nommés avec leur rôle invité', async () => {
    h.db.exec(
      "INSERT INTO user_roles (user_id, role) VALUES ('ref11', 'coach')",
    );
    seed({ roles: ['officiel'] });

    expect(served(await presences('bureau'))).toEqual({
      both: 't-u11,t-u13|',
      p11: 't-u11|',
      p13: 't-u13|',
      ref: '|officiel',
      ref11: 't-u11|officiel',
    });
  });

  it('un coach d’une partie ne reçoit que ses joueurs, avec ses seules équipes', async () => {
    seed({ roles: ['officiel'] });

    const res = await call('coach13', '/api/events/e1/presences');
    const json = await res.text();
    const response = JSON.parse(json) as AttendanceResponse;

    expect(served(response)).toEqual({ both: 't-u13|', p13: 't-u13|' });
    expect(teamsOf(response.attendance.coach?.teamPlayers)).toEqual({
      both: 't-u13',
      p13: 't-u13',
    });
    expect(response.attendance.coach?.managedTeamIds).toEqual(['t-u13']);
    for (const hidden of ['p11', 'ref', 'ref11', 't-u11', 'officiel'])
      expect(json, hidden).not.toContain(`"${hidden}"`);
  });

  it('un coach de toutes les équipes perd les invités par rôle', async () => {
    seed({ roles: ['officiel'] });

    const response = await presences('coach-all');

    expect(Object.keys(served(response)).sort()).toEqual([
      'both',
      'p11',
      'p13',
      'ref11',
    ]);
    expect(response.attendance.coach?.managedTeamIds).toEqual([
      't-u11',
      't-u13',
    ]);
    expect(Object.values(served(response)).join()).not.toContain('officiel');
  });

  it('un coach invité aussi par son rôle ne voit que ses joueurs et répond pour lui', async () => {
    seed({ roles: ['coach'] });

    const response = await presences('coach13');

    expect(Object.keys(served(response)).sort()).toEqual(['both', 'p13']);
    expect(response.attendance.answers.map((a) => a.userId)).toEqual([
      'coach13',
    ]);
  });

  it('un coach sans équipe dans l’évènement lit la liste comme tout invité', async () => {
    seed({ roles: ['coach'] });

    const response = await presences('coach-out');

    expect(response.attendance.coach).toBeNull();
    expect(Object.keys(served(response))).toHaveLength(7);
  });

  it('le mode rendu à un coach d’une partie est celui de ses équipes', async () => {
    seed({
      teams: [
        { id: 't-u11', mode: 'selection' },
        { id: 't-u13', mode: 'team' },
      ],
    });

    expect((await presences('coach13')).attendance.invitation.mode).toBe(
      'team',
    );
    expect((await presences('bureau')).attendance.invitation.mode).toBe(
      'selection',
    );
  });

  it('le bureau ne lit toujours aucun nom sur un match', async () => {
    h.seed.event({
      id: 'e1',
      teamId: 't-u11',
      type: 'match',
      startsAt: STARTS_AT,
      launchedAt: '2027-01-01T10:00',
    });

    expect((await call('bureau', '/api/events/e1/presences')).status).toBe(404);
  });
});

describe('choisir les invités', () => {
  it('un coach d’une partie ne règle que ses joueurs', async () => {
    seed();

    const response = await read(await invite('coach13', 'selection', ['p13']));

    expect(modes()).toEqual(['t-u11:team', 't-u13:selection']);
    // `both` stays invited through U11, still in « whole team » mode.
    expect(Object.keys(served(response))).toEqual(['both', 'p13']);
    expect(Object.keys(served(await presences('bureau'))).sort()).toEqual([
      'both',
      'p11',
      'p13',
      'ref11',
    ]);
    expect(sent()).toEqual([]);
  });

  it('les sortis sont prévenus, les entrants convoqués', async () => {
    seed();

    await invite('bureau', 'selection', ['p11', 'p13']);
    expect(sent()).toEqual([
      'both:convocation-retiree',
      'ref11:convocation-retiree',
    ]);
    h.db.exec('DELETE FROM sent');
    await invite('bureau', 'team');

    expect(modes()).toEqual(['t-u11:team', 't-u13:team']);
    expect(sent()).toEqual(['both:convocation', 'ref11:convocation']);
  });

  it('décocher un joueur invité aussi par son rôle garde sa réponse', async () => {
    seed({ roles: ['officiel'] });
    await setStatus('bureau', 'ref11', 'present');
    await setStatus('bureau', 'ref', 'absent');
    await setStatus('bureau', 'p11', 'present');

    await invite('bureau', 'selection', ['p13']);

    expect(rows()).toEqual(['p13:1:-', 'ref:0:absent', 'ref11:0:present']);
    expect(sent()).toEqual([
      'both:convocation-retiree',
      'p11:convocation-retiree',
    ]);
  });

  it.each([
    ['un joueur d’une autre équipe', 'coach13', ['p11']],
    ['un invité par rôle non joueur', 'bureau', ['ref']],
  ])('refuse %s', async (_, who, ids) => {
    seed({ roles: ['officiel'] });

    expect((await invite(who, 'selection', ids)).status).toBe(400);
    expect(modes()).toEqual(['t-u11:team', 't-u13:team']);
    expect(rows()).toEqual([]);
  });

  it.each(['coach-out', 'p11'])('%s est refusé', async (who) => {
    seed({ roles: ['coach'] });

    expect((await invite(who, 'team')).status).toBe(403);
  });

  describe('un joueur commun à deux équipes et deux coachs', () => {
    beforeEach(() => {
      h.seed.account({
        id: 'coach11',
        roles: ['coach'],
        firstName: 'coach11',
        coached: ['t-u11'],
      });
      h.seed.subscription('coach11');
      seed();
    });

    it('la sélection d’un coach reste quand l’autre valide la sienne sans lui', async () => {
      await invite('coach11', 'selection', ['both']);
      await setStatus('coach11', 'both', 'present');
      h.db.exec('DELETE FROM sent');

      await invite('coach13', 'selection', ['p13']);

      expect(rows()).toEqual(['both:1:present', 'p13:1:-']);
      expect(sent()).not.toContain('both:convocation-retiree');
    });

    it('il se décoche quand l’autre équipe invite tous ses joueurs', async () => {
      await invite('coach11', 'selection', ['both']);
      await invite('coach11', 'selection', ['p11']);
      await invite('coach13', 'selection', ['p13']);

      expect(rows()).toEqual(['p11:1:-', 'p13:1:-']);
    });

    it('après le début, sa réponse reste aussi', async () => {
      await setStatus('bureau', 'both', 'present');
      vi.setSystemTime(new Date('2027-01-30T11:00:00Z'));

      await invite('coach13', 'selection', []);

      expect(rows()).toContain('both:1:present');
    });
  });

  it('sans équipe, il n’y a rien à choisir', async () => {
    seed({ teams: [], roles: ['officiel'] });

    expect((await invite('bureau', 'selection', [])).status).toBe(400);
  });

  it('après le début, la liste se corrige à la main, joueurs seuls', async () => {
    seed({ roles: ['officiel'] });
    await setStatus('bureau', 'ref11', 'present');
    vi.setSystemTime(new Date('2027-01-30T11:00:00Z'));
    h.db.exec('DELETE FROM sent');

    expect((await invite('coach13', 'team')).status).toBe(400);
    expect((await invite('coach13', 'selection', [])).status).toBe(200);

    expect(rows()).toEqual([
      'both:1:-',
      'p11:1:-',
      'ref:0:-',
      'ref11:1:present',
    ]);

    await invite('bureau', 'selection', ['p13']);

    expect(rows()).toEqual(['p13:1:-', 'ref:0:-', 'ref11:0:present']);
    expect(sent()).toEqual([]);
  });
});

describe('les lignes du calendrier', () => {
  const rowsFor = async (userIds: string[]) =>
    new AttendanceRepository(asD1(h.db)).otherGuestRows(['e1'], userIds);

  it('ne rend que les comptes demandés, et seulement s’ils sont invités', async () => {
    seed({ roles: ['officiel'] });
    await setStatus('bureau', 'ref', 'present');

    expect(await rowsFor(['ref', 'p13', 'coach-out'])).toEqual(
      new Map([
        [
          'e1',
          new Map([
            ['ref', 'present'],
            ['p13', null],
          ]),
        ],
      ]),
    );
    expect(await rowsFor([])).toEqual(new Map());
  });

  it('liste figée : les lignes font foi', async () => {
    seed({ roles: ['officiel'] });
    await setStatus('bureau', 'p11', 'absent');
    h.db.exec(
      `UPDATE events SET invitees_frozen_at = '2027-01-11T10:00' WHERE id = 'e1'`,
    );

    expect(await rowsFor(['p11', 'p13'])).toEqual(
      new Map([['e1', new Map([['p11', 'absent']])]]),
    );
  });
});

describe('saisir un état', () => {
  it('le bureau saisit et efface l’état de chacun', async () => {
    seed({ roles: ['officiel'] });

    for (const who of ['ref', 'p11']) {
      expect((await setStatus('bureau', who, 'present')).status).toBe(200);
    }
    await setStatus('bureau', 'p11', null);

    expect(rows()).toEqual(['p11:0:-', 'ref:0:present']);
  });

  it('un coach d’une partie saisit ses joueurs', async () => {
    seed();

    expect((await setStatus('coach13', 'both', 'absent')).status).toBe(200);
    expect(rows()).toEqual(['both:0:absent']);
  });

  it.each([
    ['un joueur d’une autre équipe', 'coach13', 'p11'],
    ['un compte non invité', 'coach13', 'coach-out'],
    ['un invité par rôle', 'coach-all', 'ref'],
    ['quiconque sans rien gérer', 'coach-out', 'p11'],
  ])('refuse %s (403)', async (_, who, target) => {
    seed({ roles: ['officiel', 'coach'] });

    expect((await setStatus(who, target, 'present')).status).toBe(403);
    expect(rows()).toEqual([]);
  });

  it('409 pour le bureau sur un compte non invité', async () => {
    seed();

    expect((await setStatus('bureau', 'ref', 'present')).status).toBe(409);
  });
});

describe('GET /events/autre/joueurs', () => {
  const players = (as: string, query: string) =>
    call(as, `/api/events/autre/joueurs${query}`);

  it('rend les joueurs des équipes demandées, une fois chacun', async () => {
    const res = await players('coach-all', '?teamId=t-u11&teamId=t-u13');

    expect(res.status).toBe(200);
    const body = (await res.json()) as { players: AttendancePlayerDto[] };
    expect(teamsOf(body.players)).toEqual({
      both: 't-u11,t-u13',
      p11: 't-u11',
      p13: 't-u13',
      ref11: 't-u11',
    });
  });

  it('est ouverte au bureau', async () => {
    expect((await players('bureau', '?teamId=t-u15')).status).toBe(200);
  });

  it.each([
    ['coach13', '?teamId=t-u11&teamId=t-u13'],
    ['p11', '?teamId=t-u11'],
    ['coach13', ''],
  ])('404 pour %s avec « %s »', async (who, query) => {
    expect((await players(who, query)).status).toBe(404);
  });
});

describe('rôle « Parent » invité', () => {
  beforeEach(() => {
    // `mother` is also a coach; her child without access plays in U13.
    h.seed.account({
      id: 'mother',
      roles: ['coach', 'parent'],
      firstName: 'mother',
    });
    h.seed.account({ id: 'father', roles: ['parent'], firstName: 'father' });
    h.seed.account({
      id: 'kid',
      roles: ['joueur'],
      played: ['t-u13'],
      email: null,
      firstName: 'kid',
      birthDate: '2016-01-01',
    });
    h.seed.link('kid', 'mother');
  });

  const answer = (as: string, userId: string, status: string) =>
    call(as, '/api/events/e1/presences/reponse', 'PUT', { userId, status });

  it('chaque compte est invité une fois, pour lui-même et sans ses enfants', async () => {
    seed({ teams: [], roles: ['coach', 'parent'] });

    const response = await presences('bureau');

    expect(served(response)).toMatchObject({
      mother: '|coach,parent',
      father: '|parent',
    });
    expect(served(response)).not.toHaveProperty('kid');
    expect(
      response.attendance.invitees.filter((i) => i.userId === 'mother'),
    ).toHaveLength(1);
  });

  it('le parent répond pour lui et, séparément, pour son enfant sans accès', async () => {
    seed({ teams: ['t-u13'], roles: ['parent'] });

    expect(
      (await presences('mother')).attendance.answers.map((a) => a.userId),
    ).toEqual(['mother', 'kid']);
    expect((await answer('mother', 'mother', 'absent')).status).toBe(200);
    expect((await answer('mother', 'kid', 'present')).status).toBe(200);

    expect(rows()).toEqual(['kid:0:present', 'mother:0:absent']);
  });

  it('il répond jusqu’au début, pas après', async () => {
    seed({ teams: [], roles: ['parent'] });

    expect((await answer('father', 'father', 'present')).status).toBe(200);
    vi.setSystemTime(new Date('2027-01-30T11:00:00Z'));

    expect((await answer('father', 'father', 'absent')).status).not.toBe(200);
    expect(rows()).toEqual(['father:0:present']);
  });

  it('un parent invité lit les noms des autres invités', async () => {
    seed({ teams: ['t-u13'], roles: ['parent'] });

    const response = await presences('father');

    expect(response.attendance.coach).toBeNull();
    expect(Object.keys(served(response)).sort()).toEqual([
      'both',
      'father',
      'kid',
      'mother',
      'p13',
    ]);
  });
});
