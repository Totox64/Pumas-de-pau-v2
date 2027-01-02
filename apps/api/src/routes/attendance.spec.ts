import { vi } from 'vitest';
import type { AttendanceResponse } from '@pumas/shared-contracts';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

vi.mock('../push/send', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../push/send')>()),
  drainOutbox: vi.fn(async () => ({
    claimed: 0,
    delivered: 0,
    retried: 0,
    abandoned: 0,
  })),
}));

/** Club time is UTC+1 in December: 10:00 club time. */
const NOW = '2026-12-01T09:00:00.000Z';
/** 19:30 club time on 5 December, after the start of `e1` and `e2`. */
const AFTER_START = '2026-12-05T18:30:00.000Z';

describe('routes des présences', () => {
  let h: SqliteHarness;

  const as = async (
    user: string,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    await h.loginAs(user);
    return h.request(`/api${path}`, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
  };
  const get = (user: string, path: string) => as(user, 'GET', path);
  const put = (user: string, path: string, body: unknown) =>
    as(user, 'PUT', path, body);
  const answer = (
    user: string,
    eventId: string,
    userId: string,
    status: string,
  ) => put(user, `/events/${eventId}/presences/reponse`, { userId, status });
  const mark = (
    user: string,
    eventId: string,
    userId: string,
    status: string | null,
  ) => put(user, `/events/${eventId}/presences/${userId}`, { status });
  const invite = (user: string, eventId: string, body: unknown) =>
    put(user, `/events/${eventId}/presences/invites`, body);

  const code = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;
  const rows = (eventId: string) =>
    h.db
      .prepare(
        'SELECT user_id, status, set_by_coach FROM event_invitees WHERE event_id = ? ORDER BY user_id',
      )
      .all(eventId)
      .map((r) => {
        const row = r as {
          user_id: string;
          status: string | null;
          set_by_coach: number;
        };
        return {
          userId: row.user_id,
          status: row.status,
          byCoach: row.set_by_coach === 1,
        };
      });
  const outbox = () =>
    h
      .outbox()
      .map((o) => [o.userId, o.notification.type])
      .sort();

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'coach2', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'coach-t2', roles: ['coach'], coached: ['t2'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    for (const [id, firstName] of [
      ['p1', 'Ann'],
      ['p2', 'Bob'],
    ]) {
      h.seed.account({
        id,
        firstName,
        lastName: 'Martin',
        roles: ['joueur'],
        played: ['t1'],
      });
    }
    h.seed.account({
      id: 'p3',
      firstName: 'Cid',
      roles: ['joueur'],
      played: ['t2'],
    });
    h.seed.account({
      id: 'kid',
      firstName: 'Kim',
      email: null,
      birthDate: '2014-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'dad', roles: [] });
    h.seed.link('kid', 'dad');
    h.seed.account({
      id: 'teen',
      firstName: 'Tom',
      birthDate: '2011-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'mom', roles: [] });
    h.seed.link('teen', 'mom');
    for (const id of [
      'coach',
      'coach2',
      'admin',
      'p1',
      'p2',
      'p3',
      'dad',
      'teen',
      'mom',
    ]) {
      h.seed.subscription(id);
    }
    // e1: launched, upcoming, whole team.
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      startsAt: '2026-12-05T18:00',
      launchedAt: '2026-11-28T18:00',
    });
    // e0: not launched (invitation on 13 December).
    h.seed.event({ id: 'e0', teamId: 't1', startsAt: '2026-12-20T18:00' });
    // e2: launched, upcoming, selection of p1.
    h.seed.event({
      id: 'e2',
      teamId: 't1',
      startsAt: '2026-12-05T19:00',
      launchedAt: '2026-11-28T19:00',
      mode: 'selection',
    });
    h.seed.invitee('e2', 'p1');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('avant le lancement, un joueur n’a pas l’onglet, le coach l’a et saisit un état', async () => {
    expect((await get('p1', '/events/e0/presences')).status).toBe(404);
    expect((await get('coach', '/events/e0/presences')).status).toBe(200);
    const res = await mark('coach', 'e0', 'p1', 'present');
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceResponse;
    expect(body.attendance.invitees.find((i) => i.userId === 'p1')).toEqual({
      userId: 'p1',
      firstName: 'Ann',
      lastName: 'Martin',
      status: 'present',
      setByCoach: true,
    });
    expect(body.attendance.coach?.teamPlayers.map((p) => p.userId)).toEqual([
      'p1',
      'p2',
      'kid',
      'teen',
    ]);
  });

  it('un invité lit les noms et les états des autres invités', async () => {
    h.seed.invitee('e1', 'p2', 'absent', true);
    const res = await get('p1', '/events/e1/presences');
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceResponse;
    expect(body.attendance.invitees).toEqual([
      { userId: 'p1', firstName: 'Ann', lastName: 'Martin', status: null },
      { userId: 'p2', firstName: 'Bob', lastName: 'Martin', status: 'absent' },
      { userId: 'kid', firstName: 'Kim', lastName: 'Nom', status: null },
      { userId: 'teen', firstName: 'Tom', lastName: 'Nom', status: null },
    ]);
    expect(body.attendance.coach).toBeNull();
    expect(body.attendance.answers).toEqual([
      {
        userId: 'p1',
        firstName: 'Ann',
        lastName: 'Martin',
        self: true,
        status: null,
        canAnswer: true,
      },
    ]);
    expect(body.summary).toEqual({
      tab: true,
      answers: [
        { userId: 'p1', childFirstName: null, status: null, canAnswer: true },
      ],
      hasStatuses: false,
    });
  });

  it('un joueur de l’équipe non sélectionné ne lit rien', async () => {
    const res = await get('p2', '/events/e2/presences');
    expect(res.status).toBe(404);
    expect(await code(res)).toBe('EVENT_NOT_FOUND');
  });

  it('un coach d’une autre équipe et un bureau admin non coach ne lisent aucun nom', async () => {
    for (const user of ['coach-t2', 'admin']) {
      const res = await get(user, '/events/e1/presences');
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain('Ann');
    }
    const missing = await get('coach', '/events/inconnu/presences');
    expect(missing.status).toBe(404);
    expect(await code(missing)).toBe('EVENT_NOT_FOUND');
  });

  it('un évènement invisible répond 404 avant tout contrôle du corps ou du rôle', async () => {
    for (const res of [
      await put('coach-t2', '/events/e1/presences/reponse', {}),
      await mark('coach-t2', 'e1', 'p1', 'present'),
      await invite('coach-t2', 'e1', {}),
    ]) {
      expect(res.status).toBe(404);
      expect(await code(res)).toBe('EVENT_NOT_FOUND');
    }
    expect(rows('e1')).toEqual([]);
  });

  it('un corps de réponse invalide est refusé', async () => {
    const res = await answer('p1', 'e1', 'p1', 'peut-être');
    expect(res.status).toBe(400);
  });

  it('un invité répond et change d’avis jusqu’au début', async () => {
    expect((await answer('p1', 'e1', 'p1', 'present')).status).toBe(200);
    const res = await answer('p1', 'e1', 'p1', 'absent');
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceResponse;
    expect(body.attendance.answers[0].status).toBe('absent');
    expect(body.summary?.answers).toEqual([
      { userId: 'p1', childFirstName: null, status: 'absent', canAnswer: true },
    ]);
    vi.setSystemTime(new Date(AFTER_START));
    const late = await answer('p1', 'e1', 'p1', 'present');
    expect(late.status).toBe(409);
    expect(await code(late)).toBe('EVENT_STARTED');
    expect(rows('e1')).toEqual([
      { userId: 'p1', status: 'absent', byCoach: false },
    ]);
  });

  it('répondre avant le lancement est refusé', async () => {
    const res = await answer('p1', 'e0', 'p1', 'present');
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('ATTENDANCE_NOT_LAUNCHED');
    expect(rows('e0')).toEqual([]);
  });

  it('un parent répond pour son enfant sans accès', async () => {
    const res = await answer('dad', 'e1', 'kid', 'present');
    expect(res.status).toBe(200);
    expect(rows('e1')).toEqual([
      { userId: 'kid', status: 'present', byCoach: false },
    ]);
  });

  it('un parent qui passe son enfant de présent à absent notifie les coachs', async () => {
    await answer('dad', 'e1', 'kid', 'present');
    await answer('dad', 'e1', 'kid', 'absent');
    await h.flush();
    expect(outbox()).toEqual([
      ['coach', 'desistement'],
      ['coach2', 'desistement'],
    ]);
  });

  it('un désistement dont l’envoi échoue ne journalise que la classe d’erreur', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await answer('p1', 'e1', 'p1', 'present');
    const prepare = h.env.DB.prepare.bind(h.env.DB);
    vi.spyOn(h.env.DB, 'prepare').mockImplementation((sql: string) => {
      if (sql.includes('SELECT id, name FROM teams'))
        throw new Error('D1 down: event e1, user p1');
      return prepare(sql);
    });

    expect((await answer('p1', 'e1', 'p1', 'absent')).status).toBe(200);
    await h.flush();

    expect(err.mock.calls).toEqual([
      ['push-desistement: envoi en échec', 'Error'],
    ]);
  });

  it('un parent ne répond pas pour son enfant non invité', async () => {
    const res = await answer('dad', 'e2', 'kid', 'present');
    expect(res.status).toBe(409);
    expect(await code(res)).toBe('NOT_INVITED');
    expect(rows('e2').map((r) => r.userId)).toEqual(['p1']);
  });

  it('une réponse ne recrée pas la ligne d’un invité retiré par le coach entre la lecture et l’écriture', async () => {
    const prepare = h.env.DB.prepare.bind(h.env.DB);
    vi.spyOn(h.env.DB, 'prepare').mockImplementation((sql: string) => {
      // The coach removes p1 from the selection just before the write.
      if (sql.includes('INSERT INTO event_invitees'))
        h.db.exec("DELETE FROM event_invitees WHERE event_id = 'e2'");
      return prepare(sql);
    });

    const res = await answer('p1', 'e2', 'p1', 'present');

    expect(res.status).toBe(409);
    expect(await code(res)).toBe('NOT_INVITED');
    expect(rows('e2')).toEqual([]);
  });

  it('un parent ne répond pas pour son enfant avec accès, ni pour un compte non relié', async () => {
    for (const res of [
      await answer('mom', 'e1', 'teen', 'present'),
      await answer('dad', 'e1', 'teen', 'present'),
    ]) {
      expect(res.status).toBe(403);
      expect(await code(res)).toBe('FORBIDDEN');
    }
    expect(rows('e1')).toEqual([]);
  });

  it('un parent invité lui-même répond séparément pour lui et pour son enfant', async () => {
    h.seed.account({ id: 'pp', roles: ['joueur'], played: ['t1'] });
    h.seed.account({
      id: 'kid2',
      email: null,
      birthDate: '2015-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.link('kid2', 'pp');
    expect((await answer('pp', 'e1', 'pp', 'present')).status).toBe(200);
    const res = await answer('pp', 'e1', 'kid2', 'absent');
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceResponse;
    expect(
      body.attendance.answers.map((a) => [a.userId, a.self, a.status]),
    ).toEqual([
      ['pp', true, 'present'],
      ['kid2', false, 'absent'],
    ]);
    expect(rows('e1')).toEqual([
      { userId: 'kid2', status: 'absent', byCoach: false },
      { userId: 'pp', status: 'present', byCoach: false },
    ]);
  });

  it('la dernière saisie gagne', async () => {
    expect((await mark('coach', 'e1', 'p1', 'absent')).status).toBe(200);
    expect(rows('e1')).toEqual([
      { userId: 'p1', status: 'absent', byCoach: true },
    ]);
    expect((await answer('p1', 'e1', 'p1', 'present')).status).toBe(200);
    expect(rows('e1')).toEqual([
      { userId: 'p1', status: 'present', byCoach: false },
    ]);
  });

  it('le coach saisit après le début et revient à sans réponse', async () => {
    vi.setSystemTime(new Date(AFTER_START));
    expect((await mark('coach', 'e1', 'p1', 'present')).status).toBe(200);
    const res = await mark('coach', 'e1', 'p1', null);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceResponse;
    expect(body.attendance.invitees.find((i) => i.userId === 'p1')).toEqual(
      expect.objectContaining({ status: null, setByCoach: false }),
    );
  });

  it('un état de coach invalide est refusé', async () => {
    for (const body of [{ status: 'peut-être' }, {}]) {
      const res = await put('coach', '/events/e1/presences/p1', body);
      expect(res.status).toBe(400);
    }
    expect(rows('e1')).toEqual([]);
  });

  it('le coach ne saisit pas pour un compte hors de la liste', async () => {
    for (const [eventId, target] of [
      ['e1', 'p3'],
      ['e2', 'p2'],
    ]) {
      const res = await mark('coach', eventId, target, 'present');
      expect(res.status).toBe(409);
      expect(await code(res)).toBe('NOT_INVITED');
      expect(rows(eventId).map((r) => r.userId)).not.toContain(target);
    }
  });

  it('un coach joueur répond sur sa ligne comme un invité', async () => {
    h.seed.account({
      id: 'cp',
      roles: ['coach', 'joueur'],
      coached: ['t1'],
      played: ['t1'],
    });
    h.seed.subscription('cp');
    expect((await mark('cp', 'e1', 'cp', 'present')).status).toBe(200);
    expect(rows('e1')).toEqual([
      { userId: 'cp', status: 'present', byCoach: false },
    ]);
    expect((await mark('cp', 'e1', 'cp', 'absent')).status).toBe(200);
    await h.flush();
    expect(rows('e1')).toEqual([
      { userId: 'cp', status: 'absent', byCoach: false },
    ]);
    expect(outbox()).toEqual([
      ['coach', 'desistement'],
      ['coach2', 'desistement'],
      ['cp', 'desistement'],
    ]);
  });

  it('un coach joueur revient à sans réponse sur sa ligne comme coach', async () => {
    h.seed.account({
      id: 'cp',
      roles: ['coach', 'joueur'],
      coached: ['t1'],
      played: ['t1'],
    });
    expect((await mark('cp', 'e1', 'cp', 'present')).status).toBe(200);
    expect((await mark('cp', 'e1', 'cp', null)).status).toBe(200);
    expect(rows('e1')).toEqual([
      { userId: 'cp', status: null, byCoach: false },
    ]);
  });

  it('un passage de présent à absent notifie les coachs, sans nom ; une saisie du coach ne notifie pas', async () => {
    await mark('coach', 'e1', 'p2', 'present');
    await mark('coach', 'e1', 'p2', 'absent');
    await h.flush();
    expect(outbox()).toEqual([]);

    await answer('p1', 'e1', 'p1', 'absent');
    await h.flush();
    expect(outbox()).toEqual([]);
    await answer('p1', 'e1', 'p1', 'present');
    await answer('p1', 'e1', 'p1', 'absent');
    await h.flush();
    expect(outbox()).toEqual([
      ['coach', 'desistement'],
      ['coach2', 'desistement'],
    ]);
    const text = JSON.stringify(h.outbox());
    expect(text).not.toContain('Ann');
    expect(text).not.toContain('Martin');
  });

  it('le coach passe en sélection : les retirés sont prévenus, leur état disparaît', async () => {
    h.seed.invitee('e1', 'p2', 'present');
    const res = await invite('coach', 'e1', {
      mode: 'selection',
      inviteeIds: ['p1'],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceResponse;
    expect(body.attendance.invitation.mode).toBe('selection');
    expect(body.attendance.invitees.map((i) => i.userId)).toEqual(['p1']);
    await h.flush();
    expect(rows('e1')).toEqual([
      { userId: 'p1', status: null, byCoach: false },
    ]);
    expect(outbox()).toEqual([
      ['dad', 'convocation-retiree'],
      ['p2', 'convocation-retiree'],
      ['teen', 'convocation-retiree'],
    ]);
  });

  it('le coach revient à toute l’équipe : les entrants sont convoqués', async () => {
    const res = await invite('coach', 'e2', { mode: 'team' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AttendanceResponse;
    expect(body.attendance.invitation.mode).toBe('team');
    await h.flush();
    expect(outbox()).toEqual([
      ['dad', 'convocation'],
      ['p2', 'convocation'],
      ['teen', 'convocation'],
    ]);
  });

  it('avant le lancement, changer la sélection ne notifie personne', async () => {
    expect(
      (await invite('coach', 'e0', { mode: 'selection', inviteeIds: ['p1'] }))
        .status,
    ).toBe(200);
    expect(rows('e0').map((r) => r.userId)).toEqual(['p1']);
    expect((await invite('coach', 'e0', { mode: 'team' })).status).toBe(200);
    await h.flush();
    expect(outbox()).toEqual([]);
  });

  it('après le début, le coach ajoute un joueur venu sans convocation, sans notification', async () => {
    vi.setSystemTime(new Date(AFTER_START));
    const res = await invite('coach', 'e2', {
      mode: 'selection',
      inviteeIds: ['p1', 'p2'],
    });
    expect(res.status).toBe(200);
    await h.flush();
    expect(rows('e2').map((r) => r.userId)).toEqual(['p1', 'p2']);
    expect(outbox()).toEqual([]);
    const frozen = h.db
      .prepare('SELECT invitees_frozen_at FROM events WHERE id = ?')
      .get('e2') as { invitees_frozen_at: string | null };
    expect(frozen.invitees_frozen_at).not.toBeNull();
  });

  it('après le début, toute l’équipe est refusée et la liste ne bouge pas', async () => {
    // Former player: answered, then left the team.
    h.seed.account({ id: 'gone', roles: ['joueur'] });
    h.seed.event({
      id: 'e3',
      teamId: 't1',
      startsAt: '2026-11-30T18:00',
      launchedAt: '2026-11-23T18:00',
      mode: 'selection',
      frozenAt: '2026-11-30T18:00',
    });
    h.seed.invitee('e3', 'p1', 'present');
    h.seed.invitee('e3', 'gone', 'present');
    h.seed.invitee('e2', 'gone', 'absent');
    vi.setSystemTime(new Date(AFTER_START));
    for (const eventId of ['e3', 'e2']) {
      const before = rows(eventId);
      const res = await invite('coach', eventId, { mode: 'team' });
      expect(res.status).toBe(400);
      expect(await code(res)).toBe('VALIDATION_ERROR');
      expect(rows(eventId)).toEqual(before);
    }
    const e2 = h.db
      .prepare('SELECT invitees_frozen_at FROM events WHERE id = ?')
      .get('e2') as { invitees_frozen_at: string | null };
    expect(e2.invitees_frozen_at).toBeNull();
    await h.flush();
    expect(outbox()).toEqual([]);
  });

  it('une sélection hors de l’équipe est refusée', async () => {
    for (const body of [
      { mode: 'selection', inviteeIds: ['p1', 'p3'] },
      { mode: 'selection', inviteeIds: ['inconnu'] },
      { mode: 'aucun' },
    ]) {
      expect((await invite('coach', 'e1', body)).status).toBe(400);
    }
    expect(rows('e1')).toEqual([]);
    const mode = h.db
      .prepare('SELECT invitees_mode FROM events WHERE id = ?')
      .get('e1') as { invitees_mode: string };
    expect(mode.invitees_mode).toBe('team');
  });

  it('un joueur ne change ni la liste ni l’état d’un autre', async () => {
    for (const res of [
      await mark('p1', 'e1', 'p2', 'absent'),
      await invite('p1', 'e1', { mode: 'selection', inviteeIds: ['p1'] }),
      await answer('p1', 'e1', 'p2', 'absent'),
      await mark('admin', 'e1', 'p2', 'absent'),
      await invite('admin', 'e1', { mode: 'selection', inviteeIds: ['p1'] }),
    ]) {
      expect(res.status).toBe(403);
      expect(await code(res)).toBe('FORBIDDEN');
    }
    expect(rows('e1')).toEqual([]);
  });

  it('les joueurs d’une équipe ne sont listés qu’à son coach', async () => {
    const res = await get('coach', '/events/teams/t1/joueurs');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      players: [
        { userId: 'p1', firstName: 'Ann', lastName: 'Martin' },
        { userId: 'p2', firstName: 'Bob', lastName: 'Martin' },
        { userId: 'kid', firstName: 'Kim', lastName: 'Nom' },
        { userId: 'teen', firstName: 'Tom', lastName: 'Nom' },
      ],
    });
    for (const user of ['admin', 'p1', 'coach-t2']) {
      const refused = await get(user, '/events/teams/t1/joueurs');
      expect(refused.status).toBe(404);
      expect(await code(refused)).toBe('NOT_FOUND');
    }
  });

  it('un compte joueur et officiel répond des deux côtés sans effet croisé', async () => {
    h.seed.account({
      id: 'po',
      roles: ['joueur', 'officiel'],
      played: ['t1'],
    });
    h.seed.event({
      id: 'm1',
      teamId: 't1',
      type: 'match',
      startsAt: '2026-12-06T15:00',
      launchedAt: '2026-11-29T15:00',
    });
    h.db.exec(
      `INSERT INTO match_officials (event_id, validated_at, opened_at) VALUES ('m1', '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z');
       INSERT INTO event_official_responses (event_id, user_id, response) VALUES ('m1', 'po', 'absent');`,
    );
    const official = await put('po', '/events/m1/officiels/reponse', {
      response: 'absent',
    });
    expect(official.status).toBe(200);
    expect(rows('m1')).toEqual([]);
    expect((await answer('po', 'm1', 'po', 'present')).status).toBe(200);
    expect(rows('m1')).toEqual([
      { userId: 'po', status: 'present', byCoach: false },
    ]);
    expect(
      h.db
        .prepare(
          'SELECT user_id, response FROM event_official_responses WHERE event_id = ?',
        )
        .all('m1'),
    ).toEqual([{ user_id: 'po', response: 'absent' }]);
  });

  it('refuse sans session', async () => {
    expect((await h.request('/api/events/e1/presences')).status).toBe(401);
  });
});
