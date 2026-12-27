/**
 * « Autre » events — who is invited, the attendance pass, the freeze, on the
 * real statements (`sqliteHarness`).
 */
import type {
  AttendanceRatesResponse,
  EventListItemDto,
  Role,
} from '@pumas/shared-contracts';
import { formatMatchStart } from '../evenements/match-open-notification';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { AttendanceRepository } from './attendance-repository';
import { runAttendancePass } from './attendance-schedule';

const NOW = '2027-01-12T10:00:00Z';
const STARTS_AT = '2027-01-30T10:00';
const DATE = formatMatchStart(STARTS_AT);

let h: SqliteHarness;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  h = await sqliteHarness();
  h.seed.team('t-u11', 'U11');
  h.seed.team('t-u13', 'U13');
  const account = (id: string, roles: Role[], played: string[] = []) => {
    h.seed.account({ id, roles, played, firstName: id });
    h.seed.subscription(id);
  };
  account('bureau', ['bureau-admin']);
  account('p11', ['joueur'], ['t-u11']);
  account('p13', ['joueur'], ['t-u13']);
  account('both', ['joueur'], ['t-u11', 't-u13']);
  account('ref', ['officiel']);
  account('player-ref', ['joueur', 'officiel'], ['t-u13']);
  account('nobody', []);
  // The routes drain the outbox behind themselves: keep a trace of each send.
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

const answer = (as: string, userId: string, status: string, id = 'e1') =>
  call(as, `/api/events/${id}/presences/reponse`, 'PUT', { userId, status });

const inviteeIds = async (id = 'e1') =>
  (await new AttendanceRepository(h.env.DB).listInvitees([id]))
    .get(id)
    ?.map((i) => i.userId)
    .sort();

/** The rows of `e1`: `user:as_player:status`, sorted. */
const rows = () =>
  h.db
    .prepare(
      `SELECT user_id, as_player, status FROM event_invitees WHERE event_id = 'e1' ORDER BY user_id`,
    )
    .all()
    .map((r) => `${r['user_id']}:${r['as_player']}:${r['status'] ?? '-'}`);

const sent = () =>
  h.db
    .prepare('SELECT user_id, payload FROM sent')
    .all()
    .map((r) => ({
      userId: r['user_id'] as string,
      body: (JSON.parse(r['payload'] as string) as { body: string }).body,
    }));

const notified = () =>
  sent()
    .map((o) => o.userId)
    .sort();

/** A launched « Autre » of U11 and U13, unless `over` says otherwise. */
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

async function passAt(iso: string): Promise<void> {
  vi.setSystemTime(new Date(iso));
  await runAttendancePass(h.env);
}

describe('qui est invité', () => {
  it('un joueur de deux équipes n’est listé qu’une fois', async () => {
    seed();

    expect(await inviteeIds()).toEqual(['both', 'p11', 'p13', 'player-ref']);
  });

  it('les comptes d’un rôle invité, une seule fois même joueurs', async () => {
    seed({ roles: ['officiel'] });

    expect(await inviteeIds()).toEqual([
      'both',
      'p11',
      'p13',
      'player-ref',
      'ref',
    ]);
  });

  it('un rôle seul, sans équipe', async () => {
    seed({ teams: [], roles: ['officiel'] });

    expect(await inviteeIds()).toEqual(['player-ref', 'ref']);
  });

  it('modes mixtes : toute l’équipe pour l’une, la sélection pour l’autre', async () => {
    seed({
      teams: [
        { id: 't-u11', mode: 'team' },
        { id: 't-u13', mode: 'selection' },
      ],
    });
    h.seed.invitee('e1', 'p13', null, false, true);

    expect(await inviteeIds()).toEqual(['both', 'p11', 'p13']);
  });

  it('un joueur non retenu reste invité par son rôle, avant et après sa réponse', async () => {
    seed({
      teams: [{ id: 't-u13', mode: 'selection' }],
      roles: ['officiel'],
    });
    expect(await inviteeIds()).toEqual(['player-ref', 'ref']);

    expect((await answer('player-ref', 'player-ref', 'present')).status).toBe(
      200,
    );

    expect(rows()).toEqual(['player-ref:0:present']);
    expect(await inviteeIds()).toEqual(['player-ref', 'ref']);
  });
});

describe('convocation', () => {
  const create = (over: Record<string, unknown> = {}) =>
    call('bureau', '/api/events', 'POST', {
      type: 'autre',
      title: 'Repas secret',
      teamIds: ['t-u11', 't-u13'],
      roles: ['officiel'],
      startsAt: STARTS_AT,
      endsAt: '2027-01-30T12:00',
      meetingAt: null,
      location: null,
      notes: null,
      inviteLeadDays: 30,
      ...over,
    });

  it('chaque invité est notifié une fois, sans titre ni rôle', async () => {
    expect((await create()).status).toBe(201);

    expect(notified()).toEqual(['both', 'p11', 'p13', 'player-ref', 'ref']);
    expect(new Set(sent().map((o) => o.body))).toEqual(
      new Set([`Évènement U11, U13 · ${DATE} — répondez présent ou absent.`]),
    );
  });

  it('sans équipe, aucune n’est citée', async () => {
    await create({ teamIds: [] });

    expect(sent()[0].body).toBe(
      `Évènement · ${DATE} — répondez présent ou absent.`,
    );
  });

  it('les parents d’un invité par rôle non joueur ne sont pas notifiés', async () => {
    h.seed.account({ id: 'mum', roles: [] });
    h.seed.subscription('mum');
    h.seed.account({
      id: 'young-ref',
      roles: ['officiel'],
      email: null,
      birthDate: '2015-01-01',
    });
    h.seed.link('young-ref', 'mum');

    await create({ teamIds: [], roles: ['officiel'] });

    expect(notified()).toEqual(['player-ref', 'ref']);
  });

  it('les parents d’un joueur sans accès le sont', async () => {
    h.seed.account({ id: 'mum', roles: [] });
    h.seed.subscription('mum');
    h.seed.account({
      id: 'young',
      roles: ['joueur'],
      played: ['t-u11'],
      email: null,
      birthDate: '2015-01-01',
    });
    h.seed.link('young', 'mum');

    await create({ teamIds: ['t-u11'], roles: [] });

    expect(notified()).toContain('mum');
  });

  it('la relance vise les seuls invités sans réponse', async () => {
    seed({ roles: ['officiel'], reminderAt: '2027-01-15T10:00' });
    await answer('ref', 'ref', 'present');
    h.db.exec('DELETE FROM sent');

    await passAt('2027-01-15T10:00:00Z');

    expect(notified()).toEqual(['both', 'p11', 'p13', 'player-ref']);
  });
});

describe('réponses', () => {
  it('chacun répond, le joueur de deux équipes une seule fois', async () => {
    seed({ roles: ['officiel'] });

    for (const who of ['both', 'ref'])
      expect((await answer(who, who, 'present')).status, who).toBe(200);
    await answer('both', 'both', 'absent');

    expect(rows()).toEqual(['both:0:absent', 'ref:0:present']);
  });

  it('un compte non invité est refusé', async () => {
    seed();

    expect((await answer('ref', 'ref', 'present')).status).toBe(404);
    expect((await answer('bureau', 'bureau', 'present')).status).toBe(403);
  });

  it('la liste porte l’onglet et la réponse d’un invité par rôle', async () => {
    seed({ roles: ['officiel'] });

    const res = await call('ref', '/api/events?from=2027-01-01&to=2027-02-28');
    const { events } = (await res.json()) as { events: EventListItemDto[] };

    expect(events[0].attendance).toEqual({
      tab: true,
      answers: [
        {
          userId: 'ref',
          childFirstName: null,
          status: null,
          canAnswer: true,
        },
      ],
      hasStatuses: false,
    });
  });

  it('une réponse qui n’est plus celle d’un invité n’est pas rendue', async () => {
    seed({ teams: [{ id: 't-u11', mode: 'selection' }] });
    h.seed.invitee('e1', 'p11', 'present');

    const res = await call('p11', '/api/events?from=2027-01-01&to=2027-02-28');
    const { events } = (await res.json()) as { events: EventListItemDto[] };

    expect(events[0].attendance).toBeNull();
    expect((await answer('p11', 'p11', 'present')).status).toBe(409);
  });
});

describe('gel au début', () => {
  it('écrit chaque invité avec la façon dont il l’est, réponses gardées', async () => {
    seed({
      teams: [
        { id: 't-u11', mode: 'team' },
        { id: 't-u13', mode: 'selection' },
      ],
      roles: ['officiel'],
    });
    h.seed.invitee('e1', 'ref', 'present');
    h.seed.invitee('e1', 'player-ref', 'absent');
    h.seed.invitee('e1', 'both', 'present');
    // Left behind: neither selected nor invited by role.
    h.seed.invitee('e1', 'p13', 'present');

    await passAt('2027-01-30T10:00:00Z');

    expect(rows()).toEqual([
      'both:1:present',
      'p11:1:-',
      'player-ref:0:absent',
      'ref:0:present',
    ]);
    expect(await inviteeIds()).toEqual(['both', 'p11', 'player-ref', 'ref']);
  });

  it('la liste figée ne bouge plus', async () => {
    seed({ roles: ['officiel'] });
    await passAt('2027-01-30T10:00:00Z');
    h.db.exec("DELETE FROM user_played_teams WHERE user_id = 'p11'");
    h.db.exec("DELETE FROM user_roles WHERE user_id = 'ref'");

    expect(await inviteeIds()).toEqual([
      'both',
      'p11',
      'p13',
      'player-ref',
      'ref',
    ]);
  });
});

describe('compte modifié', () => {
  const update = (id: string, roles: Role[], playedTeamIds: string[] = []) =>
    call('bureau', `/api/users/${id}`, 'PUT', {
      firstName: id,
      lastName: 'Nom',
      birthDate: '1990-01-01',
      licenceNumber: null,
      roles,
      teamIds: [],
      playedTeamIds,
    });

  it('un invité par rôle sans équipe jouée garde sa réponse', async () => {
    seed({ roles: ['officiel'] });
    await answer('ref', 'ref', 'present');

    expect((await update('ref', ['officiel'])).status).toBe(200);

    expect(rows()).toEqual(['ref:0:present']);
    expect(notified()).toEqual([]);
  });

  it('un rôle invité gagné : convoqué une fois', async () => {
    seed({ roles: ['officiel'] });

    await update('nobody', ['officiel']);

    expect(await inviteeIds()).toContain('nobody');
    expect(notified()).toEqual(['nobody']);
  });

  it('une équipe gagnée : convoqué une fois', async () => {
    seed();

    await update('nobody', ['joueur'], ['t-u11', 't-u13']);

    expect(notified()).toEqual(['nobody']);
    expect(sent()[0].body).toBe(
      `Évènement U11, U13 · ${DATE} — répondez présent ou absent.`,
    );
  });

  it('déjà invité à un autre titre : pas reconvoqué', async () => {
    seed({ roles: ['officiel'] });

    await update('p11', ['joueur', 'officiel'], ['t-u11', 't-u13']);
    await update('ref', ['officiel', 'joueur'], ['t-u11']);

    expect(notified()).toEqual([]);
  });

  it('une équipe en sélection ne convoque pas l’arrivant', async () => {
    seed({ teams: [{ id: 't-u11', mode: 'selection' }] });

    await update('nobody', ['joueur'], ['t-u11']);

    expect(await inviteeIds()).toEqual([]);
    expect(notified()).toEqual([]);
  });

  it('rôle perdu : sorti, sa réponse avec', async () => {
    seed({ roles: ['officiel'] });
    await answer('ref', 'ref', 'present');

    await update('ref', []);

    expect(rows()).toEqual([]);
    expect(await inviteeIds()).not.toContain('ref');
  });

  it('rôle perdu mais encore joueur : gardé avec sa réponse', async () => {
    seed({ roles: ['officiel'] });
    await answer('player-ref', 'player-ref', 'present');

    await update('player-ref', ['joueur'], ['t-u13']);

    expect(rows()).toEqual(['player-ref:0:present']);
  });

  it('équipe perdue sans autre titre : la réponse part', async () => {
    seed();
    await answer('p11', 'p11', 'present');

    await update('p11', ['joueur'], []);

    expect(rows()).toEqual([]);
  });

  it('une équipe sur deux perdue : la réponse reste', async () => {
    seed();
    await answer('both', 'both', 'present');

    await update('both', ['joueur'], ['t-u13']);

    expect(rows()).toEqual(['both:0:present']);
  });

  it('retiré puis revenu dans une équipe en sélection : plus retenu', async () => {
    seed({
      teams: [{ id: 't-u13', mode: 'selection' }],
      roles: ['officiel'],
    });
    h.seed.invitee('e1', 'player-ref', 'present', false, true);

    await update('player-ref', ['officiel']);
    expect(rows()).toEqual(['player-ref:0:present']);
    await update('player-ref', ['joueur'], ['t-u13']);

    expect(await inviteeIds()).toEqual(['ref']);
    expect(rows()).toEqual([]);
  });

  it('après le début, rien ne bouge', async () => {
    seed({ roles: ['officiel'] });
    await answer('ref', 'ref', 'present');
    await passAt('2027-01-30T10:00:00Z');
    vi.setSystemTime(new Date('2027-02-05T10:00:00Z'));
    const frozen = rows();
    h.db.exec('DELETE FROM sent');

    await update('ref', []);
    await update('p11', ['joueur'], []);
    await update('nobody', ['officiel']);

    expect(rows()).toEqual(frozen);
    expect(notified()).toEqual([]);
  });
});

describe('suppression', () => {
  it('prévient les invités de l’annulation', async () => {
    seed({ roles: ['officiel'] });

    expect((await call('bureau', '/api/events/e1', 'DELETE')).status).toBe(204);

    expect(notified()).toEqual(['both', 'p11', 'p13', 'player-ref', 'ref']);
    expect(sent()[0].body).toBe(
      `Évènement U11, U13 · ${DATE} — il n’aura pas lieu.`,
    );
  });
});

describe('taux de présence', () => {
  it('un « Autre » passé n’y compte pas', async () => {
    h.db.exec(
      "INSERT INTO user_roles (user_id, role) VALUES ('bureau', 'coach')",
    );
    h.db.exec(
      "INSERT INTO user_teams (user_id, team_id) VALUES ('bureau', 't-u11')",
    );
    seed({ roles: ['officiel'] });
    await answer('p11', 'p11', 'present');
    await passAt('2027-01-30T10:00:00Z');
    vi.setSystemTime(new Date('2027-02-05T10:00:00Z'));

    const res = await call(
      'bureau',
      '/api/presences/taux?from=2027-01-01&to=2027-02-28',
    );
    const { teams } = (await res.json()) as AttendanceRatesResponse;

    expect([teams[0].trainings, teams[0].matches]).toEqual([0, 0]);
    expect(teams[0].rows.map((r) => r.training.counted)).toEqual([0, 0]);
    expect(teams[0].rows.map((r) => r.match.counted)).toEqual([0, 0]);
  });
});
