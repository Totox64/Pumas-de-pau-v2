/**
 * `PUT /events/:id` on « Autre » events: teams, roles and type changes, on the
 * real statements (`sqliteHarness`).
 */
import type { EventDto, Role } from '@pumas/shared-contracts';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { AttendanceRepository } from '../attendance/attendance-repository';

const NOW = '2027-01-12T10:00:00Z';
const STARTS_AT = '2027-01-30T10:00';
const PAST = '2027-01-05T10:00';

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
    played: string[] = [],
    coached: string[] = [],
  ) => {
    h.seed.account({ id, roles, played, coached, firstName: id });
    h.seed.subscription(id);
  };
  account('bureau', ['bureau-admin']);
  account('coach', ['coach'], [], ['t-u11', 't-u13']);
  account('p11', ['joueur'], ['t-u11']);
  account('p13', ['joueur'], ['t-u13']);
  account('p15', ['joueur'], ['t-u15']);
  account('both', ['joueur'], ['t-u11', 't-u13']);
  account('ref', ['officiel']);
  account('player-ref', ['joueur', 'officiel'], ['t-u13']);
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

const otherBody = (over: Record<string, unknown> = {}) => ({
  type: 'autre',
  title: 'Assemblée',
  teamIds: ['t-u11', 't-u13'],
  roles: [],
  startsAt: STARTS_AT,
  endsAt: '2027-01-30T11:00',
  meetingAt: null,
  location: null,
  notes: null,
  ...over,
});

const teamBody = (over: Record<string, unknown> = {}) => ({
  type: 'entrainement',
  teamId: 't-u11',
  title: null,
  startsAt: STARTS_AT,
  endsAt: '2027-01-30T11:00',
  meetingAt: null,
  location: null,
  notes: null,
  ...over,
});

async function put(body: unknown, as = 'bureau', id = 'e1') {
  await h.loginAs(as);
  const res = await h.request(`/api/events/${id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  await h.flush();
  return res;
}

const eventOf = async (res: Response) =>
  ((await res.json()) as { event: EventDto }).event;

const inviteeIds = async () =>
  (await new AttendanceRepository(h.env.DB).listInvitees(['e1']))
    .get('e1')
    ?.map((i) => i.userId)
    .sort();

/** The rows of `e1`: `user:status`, sorted. */
const answers = () =>
  h.db
    .prepare(
      `SELECT user_id, status FROM event_invitees WHERE event_id = 'e1' ORDER BY user_id`,
    )
    .all()
    .map((r) => `${r['user_id']}:${r['status'] ?? '-'}`);

/** `user: body`, sorted. */
const sent = () =>
  h.db
    .prepare('SELECT user_id, payload FROM sent')
    .all()
    .map(
      (r) =>
        `${r['user_id']}: ${(JSON.parse(r['payload'] as string) as { body: string }).body.split(' · ')[0]} ${(JSON.parse(r['payload'] as string) as { title: string }).title}`,
    )
    .sort();

const count = (table: string) =>
  h.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.['n'];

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

/** A training of U11 (or `over`), launched. */
function seedTraining(
  over: Partial<Parameters<typeof h.seed.event>[0]> = {},
): void {
  h.seed.event({
    id: 'e1',
    teamId: 't-u11',
    startsAt: STARTS_AT,
    leadDays: 30,
    launchedAt: '2027-01-01T10:00',
    ...over,
  });
}

describe('équipes d’un évènement « Autre »', () => {
  it('une équipe ajoutée est convoquée, les réponses des autres restent', async () => {
    seed({ teams: ['t-u11'] });
    h.seed.invitee('e1', 'p11', 'present');

    const res = await put(otherBody({ teamIds: ['t-u11', 't-u15'] }));

    expect(res.status).toBe(200);
    expect(await eventOf(res)).toMatchObject({
      title: 'Assemblée',
      teams: [
        { id: 't-u11', inviteesMode: 'team' },
        { id: 't-u15', inviteesMode: 'team' },
      ],
    });
    expect(await inviteeIds()).toEqual(['both', 'p11', 'p15']);
    expect(answers()).toEqual(['p11:present']);
    expect(sent()).toEqual(['p15: Évènement U11, U15 Convocation']);
  });

  it('une équipe retirée sort ses joueurs, pas ceux d’une équipe restante', async () => {
    seed();
    h.seed.invitee('e1', 'both', 'present');
    h.seed.invitee('e1', 'p13', 'absent');

    const res = await put(otherBody({ teamIds: ['t-u11'] }));

    expect(res.status).toBe(200);
    expect(await inviteeIds()).toEqual(['both', 'p11']);
    expect(answers()).toEqual(['both:present']);
    expect(sent()).toEqual([
      'p13: Évènement U11, U13 Convocation retirée',
      'player-ref: Évènement U11, U13 Convocation retirée',
    ]);
  });

  it('toutes les équipes remplacées : seuls les invités des retirées sortent', async () => {
    seed({ roles: ['officiel'] });
    h.seed.invitee('e1', 'ref', 'present');
    h.seed.invitee('e1', 'p11', 'present');

    await put(otherBody({ teamIds: ['t-u15'], roles: ['officiel'] }));

    expect(await inviteeIds()).toEqual(['p15', 'player-ref', 'ref']);
    expect(answers()).toEqual(['ref:present']);
  });

  it('un évènement passé garde l’historique des autres, sans notification', async () => {
    seed({ startsAt: PAST, frozenAt: PAST });
    h.seed.invitee('e1', 'p11', 'present', false, true);
    h.seed.invitee('e1', 'p13', 'present', false, true);
    h.seed.invitee('e1', 'both', 'absent', false, true);
    // Left the club's teams since: kept as history.
    h.db.exec(`DELETE FROM user_played_teams WHERE user_id = 'p11'`);

    const res = await put(
      otherBody({
        teamIds: ['t-u11', 't-u15'],
        startsAt: PAST,
        endsAt: '2027-01-05T11:00',
      }),
    );

    expect(res.status).toBe(200);
    expect(answers()).toEqual(['both:absent', 'p11:present', 'p15:-']);
    expect(await inviteeIds()).toEqual(['both', 'p11', 'p15']);
    expect(sent()).toEqual([]);
  });

  it('un évènement commencé mais pas encore figé est figé avant d’être modifié', async () => {
    seed({ startsAt: PAST });
    h.seed.invitee('e1', 'p11', 'present');

    await put(
      otherBody({
        teamIds: ['t-u11'],
        startsAt: PAST,
        endsAt: '2027-01-05T11:00',
      }),
    );

    expect(answers()).toEqual(['both:-', 'p11:present']);
  });

  it('un évènement passé replacé à venir désigne à nouveau les joueurs actuels', async () => {
    seed({ startsAt: PAST, frozenAt: PAST });
    h.seed.invitee('e1', 'p11', 'present', false, true);
    h.seed.invitee('e1', 'p13', 'present', false, true);
    h.db.exec(`DELETE FROM user_played_teams WHERE user_id = 'p11'`);

    await put(otherBody());

    expect(answers()).toEqual(['p13:present']);
  });

  it('garder les réponses par défaut, les effacer sur demande quand l’horaire change', async () => {
    seed();
    h.seed.invitee('e1', 'p11', 'present');

    await put(otherBody({ location: 'Gymnase', responses: 'reset' }));

    expect(answers()).toEqual(['p11:-']);
    expect(sent()).toContain('p13: Évènement U11, U13 Évènement modifié');
  });

  it('sur un évènement non lancé, le choix des joueurs vaut pour ses équipes', async () => {
    seed({ launchedAt: null, leadDays: 7 });

    await put(otherBody({ inviteesMode: 'selection', inviteeIds: ['p11'] }));

    expect(await inviteeIds()).toEqual(['p11']);
  });

  it('un invité hors des équipes est refusé', async () => {
    seed({ launchedAt: null, leadDays: 7 });

    const res = await put(
      otherBody({ inviteesMode: 'selection', inviteeIds: ['p15'] }),
    );

    expect(res.status).toBe(400);
  });
});

describe('rôles d’un évènement « Autre »', () => {
  it('un rôle ajouté est convoqué, sans rappeler les joueurs déjà invités', async () => {
    seed();

    await put(otherBody({ roles: ['officiel'] }));

    expect(sent()).toEqual(['ref: Évènement U11, U13 Convocation']);
    expect(await inviteeIds()).toContain('ref');
  });

  it('un rôle retiré sort ses comptes, sauf invités par une équipe', async () => {
    seed({ roles: ['officiel'] });
    h.seed.invitee('e1', 'ref', 'present');
    h.seed.invitee('e1', 'player-ref', 'present');

    await put(otherBody());

    expect(answers()).toEqual(['player-ref:present']);
    expect(sent()).toEqual(['ref: Évènement U11, U13 Convocation retirée']);
  });

  it('sur un évènement passé, un rôle ajouté entre dans la liste sans convocation', async () => {
    seed({ startsAt: PAST, frozenAt: PAST });
    h.seed.invitee('e1', 'p11', 'present', false, true);

    await put(
      otherBody({
        roles: ['officiel'],
        startsAt: PAST,
        endsAt: '2027-01-05T11:00',
      }),
    );

    expect(await inviteeIds()).toEqual(['p11', 'player-ref', 'ref']);
    expect(sent()).toEqual([]);
  });
});

describe('droits et champs', () => {
  it('un coach modifie un « Autre » de ses équipes, sans rôle ni autre équipe', async () => {
    seed();

    expect((await put(otherBody(), 'coach')).status).toBe(200);
    expect(
      (await put(otherBody({ roles: ['officiel'] }), 'coach')).status,
    ).toBe(403);
    expect((await put(otherBody({ teamIds: ['t-u15'] }), 'coach')).status).toBe(
      403,
    );
  });

  it('un coach ne modifie pas un « Autre » qui invite un rôle', async () => {
    seed({ roles: ['officiel'] });

    expect((await put(otherBody(), 'coach')).status).toBe(404);
  });

  it.each([
    [{ title: '  ' }, 'Le titre est obligatoire.'],
    [{ teamIds: [] }, 'Choisissez au moins une équipe ou un rôle.'],
  ])('refuse %o', async (over, message) => {
    seed();

    const res = await put(otherBody(over));

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { message } });
  });
});

describe('changement de type', () => {
  it('un entraînement devient « Autre » : équipe et mode gardés, sélection comprise', async () => {
    seedTraining({ mode: 'selection', seriesId: 's1' });
    h.seed.invitee('e1', 'p11', 'present');

    const res = await put(otherBody({ teamIds: ['t-u11', 't-u15'] }));

    expect(res.status).toBe(200);
    expect(await eventOf(res)).toMatchObject({
      type: 'autre',
      seriesId: null,
      teams: [
        { id: 't-u11', inviteesMode: 'selection' },
        { id: 't-u15', inviteesMode: 'team' },
      ],
    });
    expect(await inviteeIds()).toEqual(['p11', 'p15']);
    expect(answers()).toEqual(['p11:present']);
    expect(sent()).toEqual(['p15: Évènement U11, U15 Convocation']);
  });

  it('un match devient « Autre » : officiels et réponses d’officiat effacés', async () => {
    seedTraining({ type: 'match' });
    h.db.exec(`
      INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count) VALUES ('e1', 0, NULL, 0);
      INSERT INTO event_official_responses (event_id, user_id, response) VALUES ('e1', 'ref', 'absent');`);

    const res = await put(otherBody({ teamIds: ['t-u11'] }));

    expect(res.status).toBe(200);
    expect(count('match_officials')).toBe(0);
    expect(count('event_official_responses')).toBe(0);
  });

  it('un match verrouillé ne devient pas « Autre »', async () => {
    seedTraining({ type: 'match' });
    h.db.exec(
      `INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, locked_at) VALUES ('e1', 0, NULL, 0, '2027-01-02T10:00:00.000Z')`,
    );

    expect((await put(otherBody({ teamIds: ['t-u11'] }))).status).toBe(409);
  });

  it('un coach ne passe pas son entraînement en « Autre » sur l’équipe d’un autre', async () => {
    seedTraining();

    const res = await put(otherBody({ teamIds: ['t-u11', 't-u15'] }), 'coach');

    expect(res.status).toBe(403);
  });

  it('« Autre » devient entraînement : une équipe, aucun rôle, titre facultatif', async () => {
    seed({ roles: ['officiel'] });
    h.seed.invitee('e1', 'p11', 'present');
    h.seed.invitee('e1', 'p13', 'present');
    h.seed.invitee('e1', 'ref', 'present');

    const res = await put(teamBody());

    expect(res.status).toBe(200);
    expect(await eventOf(res)).toMatchObject({
      type: 'entrainement',
      teamId: 't-u11',
      title: null,
    });
    expect(count('event_teams')).toBe(0);
    expect(count('event_roles')).toBe(0);
    expect(answers()).toEqual(['p11:present']);
    expect(await inviteeIds()).toEqual(['both', 'p11']);
    expect(sent()).toEqual([
      'p13: Évènement U11, U13 Convocation retirée',
      'player-ref: Évènement U11, U13 Convocation retirée',
      'ref: Évènement U11, U13 Convocation retirée',
    ]);
  });

  it('« Autre » en sélection devient entraînement en gardant sa sélection', async () => {
    seed({
      teams: [{ id: 't-u11', mode: 'selection' }],
      roles: ['officiel'],
    });
    h.seed.invitee('e1', 'p11', 'present', false, true);
    h.seed.invitee('e1', 'ref', 'present');

    const res = await put(teamBody());

    expect(await eventOf(res)).toMatchObject({
      invitation: { mode: 'selection' },
    });
    expect(answers()).toEqual(['p11:present']);
  });

  it('« Autre » passé devient entraînement : l’historique de l’équipe gardée reste', async () => {
    seed({ startsAt: PAST, frozenAt: PAST, roles: ['officiel'] });
    h.seed.invitee('e1', 'p11', 'present', false, true);
    h.seed.invitee('e1', 'p13', 'present', false, true);
    h.seed.invitee('e1', 'ref', 'present');
    h.db.exec(`DELETE FROM user_played_teams WHERE user_id = 'p11'`);

    await put(teamBody({ startsAt: PAST, endsAt: '2027-01-05T11:00' }));

    expect(answers()).toEqual(['p11:present']);
  });

  it('« Autre » devient match : besoin proposé, à valider', async () => {
    seed({ teams: ['t-u11'] });

    const res = await put(teamBody({ type: 'match' }));

    expect(await eventOf(res)).toMatchObject({
      type: 'match',
      officialsValidatedAt: null,
    });
    expect(count('match_officials')).toBe(1);
  });
});
