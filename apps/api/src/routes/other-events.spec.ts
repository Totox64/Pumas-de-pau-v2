/**
 * « Autre » events — read and create, through the real app on the real
 * statements (`sqliteHarness`).
 */
import type {
  EventDto,
  EventListItemDto,
  OtherEventDto,
} from '@pumas/shared-contracts';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const NOW = '2027-01-12T10:00:00Z';
const STARTS_AT = '2027-01-30T10:00';

let h: SqliteHarness;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  h = await sqliteHarness();
  h.seed.team('t-u13', 'U13');
  h.seed.team('t-u11', 'U11');
  h.seed.team('t-u15', 'U15');
  h.seed.account({ id: 'bureau', roles: ['bureau-admin'] });
  h.seed.account({
    id: 'coach',
    roles: ['coach'],
    coached: ['t-u11', 't-u13'],
  });
  h.seed.account({ id: 'kid11', roles: ['joueur'], played: ['t-u11'] });
  h.seed.account({ id: 'kid13', roles: ['joueur'], played: ['t-u13'] });
  h.seed.account({ id: 'kid15', roles: ['joueur'], played: ['t-u15'] });
});

afterEach(async () => {
  await h.flush();
  h.db.close();
  vi.useRealTimers();
});

const body = (over: Record<string, unknown> = {}) => ({
  type: 'autre',
  title: 'Photo d’équipe',
  teamIds: ['t-u13', 't-u11'],
  roles: [],
  startsAt: STARTS_AT,
  endsAt: '2027-01-30T12:00',
  meetingAt: null,
  location: 'Stade',
  notes: null,
  isPrivate: false,
  ...over,
});

async function post(
  as: string,
  payload: unknown,
  path = '/api/events',
): Promise<Response> {
  await h.loginAs(as);
  const res = await h.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  await h.flush();
  return res;
}

async function created(
  as: string,
  over: Record<string, unknown> = {},
): Promise<OtherEventDto> {
  const res = await post(as, body(over));
  expect(res.status).toBe(201);
  return ((await res.json()) as { event: OtherEventDto }).event;
}

const count = (table: string) =>
  (h.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

async function refusal(res: Response): Promise<[number, string, string]> {
  const { error } = (await res.json()) as {
    error: { code: string; message: string };
  };
  return [res.status, error.code, error.message];
}

describe('POST /events — « Autre »', () => {
  it('un évènement partagé par ses équipes, nommées et triées, sans teamId', async () => {
    const event = await created('bureau');

    expect(event.type).toBe('autre');
    expect(event.title).toBe('Photo d’équipe');
    expect(event.teams).toEqual([
      { id: 't-u11', name: 'U11', inviteesMode: 'team' },
      { id: 't-u13', name: 'U13', inviteesMode: 'team' },
    ]);
    expect(event.roles).toEqual([]);
    expect(event).not.toHaveProperty('teamId');
    expect(event).not.toHaveProperty('officials');
    expect(event.invitation.mode).toBe('team');
    expect(count('events')).toBe(1);
    expect(count('match_officials')).toBe(0);
  });

  it('les doublons d’équipes et de rôles sont retirés', async () => {
    const event = await created('bureau', {
      teamIds: ['t-u11', 't-u11'],
      roles: ['officiel', 'coach', 'officiel'],
    });

    expect(event.teams.map((t) => t.id)).toEqual(['t-u11']);
    expect(event.roles).toEqual(['coach', 'officiel']);
    expect(count('event_teams')).toBe(1);
    expect(count('event_roles')).toBe(2);
  });

  it('le bureau crée avec des rôles seuls, les cinq proposés', async () => {
    const roles = [
      'coach',
      'officiel',
      'officiel-admin',
      'bureau-admin',
      'parent',
    ];

    const event = await created('bureau', { teamIds: [], roles });

    expect(event.teams).toEqual([]);
    expect(event.roles).toEqual(roles);
  });

  it('un coach crée pour les équipes qu’il coache', async () => {
    const event = await created('coach');

    expect(event.teams.map((t) => t.name)).toEqual(['U11', 'U13']);
  });

  it('un coach est refusé sur une équipe qu’il ne coache pas', async () => {
    const res = await post('coach', body({ teamIds: ['t-u11', 't-u15'] }));

    expect((await refusal(res)).slice(0, 2)).toEqual([403, 'TEAM_FORBIDDEN']);
    expect(count('events')).toBe(0);
  });

  it.each([
    ['avec ses équipes', ['t-u11']],
    ['sans équipe', []],
  ])('un coach est refusé dès qu’il envoie un rôle, %s', async (_, teamIds) => {
    const res = await post('coach', body({ teamIds, roles: ['officiel'] }));

    expect((await refusal(res)).slice(0, 2)).toEqual([403, 'FORBIDDEN']);
    expect(count('events')).toBe(0);
  });

  it('refuse sans équipe ni rôle, avec un message', async () => {
    const res = await post('bureau', body({ teamIds: [], roles: [] }));

    expect(await refusal(res)).toEqual([
      400,
      'VALIDATION_ERROR',
      'Choisissez au moins une équipe ou un rôle.',
    ]);
    expect(count('events')).toBe(0);
  });

  it.each([null, undefined, '', '   '])(
    'refuse un titre absent ou vide (%j), avec un message',
    async (title) => {
      const res = await post('bureau', body({ title }));

      expect(await refusal(res)).toEqual([
        400,
        'VALIDATION_ERROR',
        'Le titre est obligatoire.',
      ]);
      expect(count('events')).toBe(0);
    },
  );

  it.each([
    ['le rôle joueur', { roles: ['joueur'] }],
    ['un rôle inconnu', { roles: ['visiteur'] }],
    ['des rôles absents', { roles: undefined }],
    ['des équipes absentes', { teamIds: undefined }],
    ['une équipe vide', { teamIds: [''] }],
    ['un besoin en officiels', { officials: {} }],
  ])('refuse %s', async (_, over) => {
    const res = await post('bureau', body(over));

    expect((await refusal(res)).slice(0, 2)).toEqual([400, 'VALIDATION_ERROR']);
    expect(count('events')).toBe(0);
  });

  it('refuse une équipe inexistante', async () => {
    const res = await post('bureau', body({ teamIds: ['t-u11', 'nope'] }));

    expect((await refusal(res)).slice(0, 2)).toEqual([404, 'NOT_FOUND']);
    expect(count('events')).toBe(0);
  });

  it('une sélection ne retient que des joueurs des équipes choisies', async () => {
    const event = await created('bureau', {
      inviteesMode: 'selection',
      inviteeIds: ['kid11', 'kid13'],
    });

    expect(event.invitation.mode).toBe('selection');
    expect(event.teams.map((t) => t.inviteesMode)).toEqual([
      'selection',
      'selection',
    ]);
    expect(
      h.db
        .prepare(
          'SELECT user_id, as_player FROM event_invitees ORDER BY user_id',
        )
        .all(),
    ).toEqual([
      { user_id: 'kid11', as_player: 1 },
      { user_id: 'kid13', as_player: 1 },
    ]);
  });

  it('une sélection avec un joueur d’une autre équipe est refusée', async () => {
    const res = await post(
      'bureau',
      body({ inviteesMode: 'selection', inviteeIds: ['kid15'] }),
    );

    expect((await refusal(res)).slice(0, 2)).toEqual([400, 'VALIDATION_ERROR']);
    expect(count('events')).toBe(0);
  });

  it('un match ou un entraînement sans titre reste accepté, sans équipe liée', async () => {
    for (const type of ['match', 'entrainement']) {
      const res = await post(
        'bureau',
        body({ type, title: null, teamId: 't-u11' }),
      );
      expect(res.status, type).toBe(201);
      const { event } = (await res.json()) as { event: EventDto };
      expect(event.type !== 'autre' && event.teamId).toBe('t-u11');
    }
    expect(count('event_teams')).toBe(0);
    expect(count('event_roles')).toBe(0);
  });

  it('un « Autre » ne se répète pas', async () => {
    const res = await post(
      'bureau',
      body({ weekdays: [6], until: '2027-02-27' }),
      '/api/events/series',
    );

    expect(res.status).toBe(400);
    expect(count('events')).toBe(0);
  });
});

describe('lire un « Autre »', () => {
  it('une seule ligne dans la liste, avec son titre et toutes ses équipes', async () => {
    const event = await created('bureau', { roles: ['coach'] });
    await h.loginAs('bureau');

    const res = await h.request('/api/events?from=2027-01-01&to=2027-02-28');
    const { events } = (await res.json()) as { events: EventListItemDto[] };

    expect(events).toHaveLength(1);
    expect(events[0].event).toEqual(event);
    expect(events[0].officials).toBeNull();
  });

  it('le filtre Type « autre » ne garde que les « Autre »', async () => {
    await created('bureau');
    await post(
      'bureau',
      body({ type: 'entrainement', title: null, teamId: 't-u11' }),
    );

    const res = await h.request(
      '/api/events?from=2027-01-01&to=2027-02-28&type=autre',
    );
    const { events } = (await res.json()) as { events: EventListItemDto[] };

    expect(events.map((i) => i.event.type)).toEqual(['autre']);
  });

  it('l’évènement se relit seul, avec ses équipes et ses rôles', async () => {
    const event = await created('bureau', { roles: ['officiel'] });

    const res = await h.request(`/api/events/${event.id}`);

    expect(res.status).toBe(200);
    expect(((await res.json()) as EventListItemDto).event).toMatchObject({
      teams: event.teams,
      roles: ['officiel'],
    });
  });
});
