/**
 * « Autre » events — who sees, filters and deletes them, through the real app
 * on the real statements (`sqliteHarness`).
 */
import type {
  EventListItemDto,
  OtherEventDto,
  Role,
} from '@pumas/shared-contracts';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const NOW = '2027-01-12T10:00:00Z';
const WINDOW = 'from=2027-01-01&to=2027-02-28';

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
    extra: { coached?: string[]; played?: string[] } = {},
  ) => h.seed.account({ id, roles, ...extra });
  account('bureau', ['bureau-admin']);
  account('coach-all', ['coach'], { coached: ['t-u11', 't-u13'] });
  account('coach-part', ['coach'], { coached: ['t-u13', 't-u15'] });
  account('coach-none', ['coach'], { coached: ['t-u15'] });
  account('player', ['joueur'], { played: ['t-u11'] });
  account('stranger', ['joueur'], { played: ['t-u15'] });
  account('parent', []);
  h.seed.account({
    id: 'child',
    roles: ['joueur'],
    played: ['t-u13'],
    birthDate: '2015-01-01',
  });
  h.seed.link('child', 'parent');
  account('officiel', ['officiel']);
  account('off-admin', ['officiel-admin']);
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

async function other(
  teamIds: string[],
  roles: string[] = [],
): Promise<OtherEventDto> {
  const res = await call('bureau', '/api/events', 'POST', {
    type: 'autre',
    title: 'Repas',
    teamIds,
    roles,
    startsAt: '2027-01-30T10:00',
    endsAt: '2027-01-30T12:00',
    meetingAt: null,
    location: null,
    notes: null,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { event: OtherEventDto }).event;
}

/** `null` when the event is not listed, else its `editable` flag. */
async function listed(
  as: string,
  id: string,
  filter = '',
): Promise<boolean | null> {
  const res = await call(as, `/api/events?${WINDOW}${filter}`);
  expect(res.status).toBe(200);
  const { events } = (await res.json()) as { events: EventListItemDto[] };
  return events.find((i) => i.event.id === id)?.editable ?? null;
}

const ACCOUNTS = [
  'bureau',
  'coach-all',
  'coach-part',
  'coach-none',
  'player',
  'parent',
  'stranger',
  'officiel',
  'off-admin',
] as const;

/** `E` = sees and edits, `S` = sees only, `-` = does not see. */
const MATRIX: readonly [
  string,
  string[],
  string[],
  Record<(typeof ACCOUNTS)[number], 'E' | 'S' | '-'>,
][] = [
  [
    'équipes seules',
    ['t-u11', 't-u13'],
    [],
    {
      bureau: 'E',
      'coach-all': 'E',
      'coach-part': 'S',
      'coach-none': '-',
      player: 'S',
      parent: 'S',
      stranger: '-',
      officiel: '-',
      'off-admin': '-',
    },
  ],
  [
    'équipes et rôle',
    ['t-u11', 't-u13'],
    ['officiel'],
    {
      bureau: 'E',
      'coach-all': 'S',
      'coach-part': 'S',
      'coach-none': '-',
      player: 'S',
      parent: 'S',
      stranger: '-',
      officiel: 'S',
      'off-admin': '-',
    },
  ],
  [
    'rôle seul',
    [],
    ['officiel-admin'],
    {
      bureau: 'E',
      'coach-all': '-',
      'coach-part': '-',
      'coach-none': '-',
      player: '-',
      parent: '-',
      stranger: '-',
      officiel: '-',
      'off-admin': 'S',
    },
  ],
];

describe.each(MATRIX)('« Autre », %s', (_, teamIds, roles, expected) => {
  it.each(ACCOUNTS)('%s', async (who) => {
    const event = await other(teamIds, roles);
    const seen = expected[who] !== '-';

    expect(await listed(who, event.id)).toBe(
      seen ? expected[who] === 'E' : null,
    );
    expect((await call(who, `/api/events/${event.id}`)).status).toBe(
      seen ? 200 : 404,
    );
  });

  it.each(ACCOUNTS.filter((who) => expected[who] !== 'E'))(
    '%s ne peut ni modifier ni supprimer',
    async (who) => {
      const event = await other(teamIds, roles);

      const put = await call(who, `/api/events/${event.id}`, 'PUT', {});
      const del = await call(who, `/api/events/${event.id}`, 'DELETE');

      expect([put.status, del.status]).toEqual([404, 404]);
      expect(await listed('bureau', event.id)).toBe(true);
    },
  );

  it.each(ACCOUNTS.filter((who) => expected[who] === 'E'))(
    '%s supprime',
    async (who) => {
      const event = await other(teamIds, roles);

      const res = await call(who, `/api/events/${event.id}`, 'DELETE');

      expect(res.status).toBe(204);
      expect(await listed('bureau', event.id)).toBeNull();
    },
  );
});

describe('« Autre » invitant le rôle d’un enfant joueur', () => {
  it('son parent le voit', async () => {
    h.db
      .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
      .run('child', 'officiel');
    const event = await other([], ['officiel']);

    expect(await listed('parent', event.id)).toBe(false);
  });
});

describe('filtre Équipe', () => {
  it('garde un « Autre » rattaché à l’équipe, même parmi d’autres', async () => {
    const event = await other(['t-u11', 't-u13']);

    expect(await listed('bureau', event.id, '&teamId=t-u13')).toBe(true);
    expect(await listed('bureau', event.id, '&teamId=t-u15')).toBeNull();
  });

  it('écarte un « Autre » sans équipe', async () => {
    const event = await other([], ['coach']);

    expect(await listed('bureau', event.id, '&teamId=t-u11')).toBeNull();
  });
});

describe('un « Autre » n’a pas d’officiels', () => {
  it.each([
    ['GET', '/officiels', undefined],
    ['PUT', '/officiels/besoin', {}],
    ['PUT', '/officiels/reponse', { response: 'absent' }],
    ['PUT', '/officiels/verrou', {}],
    ['DELETE', '/officiels/verrou', undefined],
  ])(
    '%s %s est refusé sans parler d’entraînement',
    async (method, path, body) => {
      const event = await other(['t-u11'], ['officiel', 'officiel-admin']);
      h.db
        .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
        .run('off-admin', 'officiel');

      const res = await call(
        'off-admin',
        `/api/events/${event.id}${path}`,
        method,
        body,
      );

      expect(res.status).toBe(400);
      expect((await res.json()) as unknown).toEqual({
        error: {
          code: 'NOT_A_MATCH',
          message: 'Seul un match porte des officiels.',
        },
      });
    },
  );
});

describe('une équipe rattachée à un « Autre »', () => {
  it('ne se supprime pas', async () => {
    await other(['t-u11', 't-u13']);
    h.db.exec(
      "DELETE FROM user_teams WHERE team_id = 't-u11'; DELETE FROM user_played_teams WHERE team_id = 't-u11'",
    );

    const res = await call('bureau', '/api/teams/t-u11', 'DELETE');

    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'TEAM_HAS_EVENTS',
    );
  });
});

describe('note de frais', () => {
  it('aucun « Autre » parmi les matchs proposés', async () => {
    await other(['t-u11']);
    vi.setSystemTime(new Date('2027-02-05T10:00:00Z'));

    const res = await call(
      'bureau',
      '/api/expense-reports/form-options?teamId=t-u11',
    );

    expect(res.status).toBe(200);
    expect(((await res.json()) as { matches: unknown[] }).matches).toEqual([]);
  });
});

describe('« Autre » invitant les coachs', () => {
  it('un coach sans aucune équipe le voit', async () => {
    h.seed.account({ id: 'coach-free', roles: ['coach'] });
    const event = await other([], ['coach']);

    expect(await listed('coach-free', event.id)).toBe(false);
  });
});

describe('rôle « Parent »', () => {
  beforeEach(() => {
    h.seed.account({ id: 'parent-only', roles: ['parent'] });
    h.seed.account({ id: 'parent-of-player', roles: ['parent'] });
    h.seed.link('child', 'parent-of-player');
    for (const [id, teamId, type] of [
      ['match-u13', 't-u13', 'match'],
      ['training-u13', 't-u13', 'entrainement'],
      ['match-u11', 't-u11', 'match'],
    ] as const)
      h.seed.event({ id, teamId, type, startsAt: '2027-01-30T14:00' });
  });

  async function listedIds(as: string): Promise<string[]> {
    const res = await call(as, `/api/events?${WINDOW}`);
    expect(res.status).toBe(200);
    const { events } = (await res.json()) as { events: EventListItemDto[] };
    return events.map((i) => i.event.id).sort();
  }

  it('seul, ne voit que les « Autre » qui invitent « Parent »', async () => {
    const invited = await other([], ['parent']);
    await other([], ['officiel']);
    await other(['t-u13']);

    expect(await listedIds('parent-only')).toEqual([invited.id]);
    expect(await listed('parent-only', invited.id)).toBe(false);
    expect((await call('parent-only', '/api/events/match-u13')).status).toBe(
      404,
    );
  });

  it('avec un enfant joueur, voit aussi les évènements de son équipe', async () => {
    const invited = await other([], ['parent']);
    const childTeam = await other(['t-u13']);

    expect(await listedIds('parent-of-player')).toEqual(
      [invited.id, childTeam.id, 'match-u13', 'training-u13'].sort(),
    );
  });

  it('le lien sans le rôle n’ouvre pas les « Autre » qui invitent « Parent »', async () => {
    const event = await other([], ['parent']);

    expect(await listed('parent', event.id)).toBeNull();
  });
});
