import { vi } from 'vitest';
import { reminderAt } from '@pumas/shared-contracts';
import type {
  EventDto,
  EventListItemDto,
  FollowingSessionsDto,
} from '@pumas/shared-contracts';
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

/** Club time is UTC+1 in December: 10:00 club time on 1 December. */
const NOW = '2026-12-01T09:00:00.000Z';
const LAUNCHED = '2026-11-28T18:00';
/** Launch of the seeded series: their reminders are not due yet. */
const SERIES_LAUNCHED = '2026-12-01T09:00';
/** Starts on 5 December at 18:00: invited on 28 November with 7 days. */
const E1_START = '2026-12-05T18:00';

describe('évènements et présences', () => {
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

  /** Hour after a `YYYY-MM-DDTHH:mm` start, like the harness seeds. */
  const hourAfter = (startsAt: string) => {
    const date = new Date(`${startsAt}:00Z`);
    date.setUTCHours(date.getUTCHours() + 1);
    return date.toISOString().slice(0, 16);
  };
  /** Full event body; unchanged fields match a seeded event of that start. */
  const body = (over: Record<string, unknown> = {}) => {
    const startsAt = (over['startsAt'] as string | undefined) ?? E1_START;
    return {
      teamId: 't1',
      type: 'entrainement',
      title: null,
      startsAt,
      endsAt: hourAfter(startsAt),
      meetingAt: null,
      location: null,
      notes: null,
      ...over,
    };
  };

  const code = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;
  const rows = (eventId: string) =>
    h.db
      .prepare(
        'SELECT user_id, status FROM event_invitees WHERE event_id = ? ORDER BY user_id',
      )
      .all(eventId)
      .map((r) => [r['user_id'], r['status']]);
  const column = (eventId: string, name: string) =>
    (
      h.db
        .prepare(`SELECT ${name} AS v FROM events WHERE id = ?`)
        .get(eventId) as { v: unknown } | undefined
    )?.v;
  const outbox = () =>
    h
      .outbox()
      .map((o) => [o.userId, o.notification.type])
      .sort();
  const titles = () =>
    h
      .outbox()
      .map((o) => [o.userId, o.notification.title])
      .sort();
  const clearOutbox = () => h.db.exec('DELETE FROM push_outbox');
  const list = async (user: string) => {
    const res = await as(user, 'GET', '/events?from=2026-12-01&to=2026-12-31');
    expect(res.status).toBe(200);
    const { events } = (await res.json()) as { events: EventListItemDto[] };
    return new Map(events.map((i) => [i.event.id, i]));
  };

  /** Launched upcoming event of t1, team mode, reminder planned. */
  const seedLaunched = (
    id: string,
    over: Partial<Parameters<SqliteHarness['seed']['event']>[0]> = {},
  ) => {
    const startsAt = over.startsAt ?? E1_START;
    h.seed.event({
      id,
      teamId: 't1',
      startsAt,
      launchedAt: LAUNCHED,
      reminderAt: reminderAt(LAUNCHED, startsAt),
      ...over,
    });
  };
  const seedSeries = (
    seriesId: string,
    dates: string[],
    launched: boolean[],
  ) => {
    dates.forEach((date, i) => {
      const startsAt = `${date}T18:00`;
      if (launched[i])
        seedLaunched(`${seriesId}-${i}`, {
          startsAt,
          seriesId,
          launchedAt: SERIES_LAUNCHED,
          reminderAt: reminderAt(SERIES_LAUNCHED, startsAt),
        });
      else
        h.seed.event({
          id: `${seriesId}-${i}`,
          teamId: 't1',
          startsAt,
          seriesId,
        });
    });
  };

  /** `cp` coaches t1 and plays in it: author and guest of its events. */
  const coachPlayer = () => {
    h.seed.account({
      id: 'cp',
      roles: ['coach', 'joueur'],
      coached: ['t1'],
      played: ['t1'],
    });
    h.seed.subscription('cp');
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.team('t2', 'U12');
    h.seed.account({ id: 'coach', roles: ['coach'], coached: ['t1'] });
    h.seed.account({ id: 'both', roles: ['coach'], coached: ['t1', 't2'] });
    h.seed.account({ id: 'admin', roles: ['bureau-admin'] });
    h.seed.account({ id: 'p1', roles: ['joueur'], played: ['t1'] });
    h.seed.account({ id: 'p2', roles: ['joueur'], played: ['t1'] });
    h.seed.account({ id: 'p3', roles: ['joueur'], played: ['t2'] });
    h.seed.account({
      id: 'kid',
      email: null,
      birthDate: '2014-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'dad', roles: [] });
    h.seed.link('kid', 'dad');
    h.seed.account({
      id: 'teen',
      birthDate: '2011-01-01',
      roles: ['joueur'],
      played: ['t1'],
    });
    h.seed.account({ id: 'mom', roles: [] });
    h.seed.link('teen', 'mom');
    for (const id of [
      'coach',
      'both',
      'admin',
      'p1',
      'p2',
      'p3',
      'dad',
      'teen',
      'mom',
    ])
      h.seed.subscription(id);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('lecture', () => {
    it('la liste signale au joueur ce qui attend sa réponse', async () => {
      seedLaunched('e1');
      h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-12-20T18:00' });

      const items = await list('p1');

      expect(items.get('e1')?.attendance).toEqual({
        tab: true,
        answers: [
          { userId: 'p1', childFirstName: null, status: null, canAnswer: true },
        ],
        hasStatuses: false,
      });
      // Not launched: no tab, nothing to answer (no summary at all for a
      // caller who cannot edit the event).
      expect(items.get('e2')?.attendance ?? null).toBeNull();
    });

    it('un parent voit l’évènement de son enfant avec accès sans pouvoir y répondre', async () => {
      seedLaunched('e1');

      expect((await list('mom')).get('e1')?.attendance).toEqual({
        tab: true,
        answers: [],
        hasStatuses: false,
      });
      expect((await list('dad')).get('e1')?.attendance).toEqual({
        tab: true,
        answers: [
          {
            userId: 'kid',
            childFirstName: 'Prénom',
            status: null,
            canAnswer: true,
          },
        ],
        hasStatuses: false,
      });
    });

    it('GET /events sert le prénom de l’enfant d’un parent dans le résumé', async () => {
      seedLaunched('e1');

      expect(
        (await list('dad')).get('e1')?.attendance?.answers[0],
      ).toMatchObject({ userId: 'kid', childFirstName: 'Prénom' });
      expect(
        (await list('p1')).get('e1')?.attendance?.answers[0]?.childFirstName,
      ).toBeNull();
    });

    it('un joueur non sélectionné consulte l’évènement sans onglet', async () => {
      seedLaunched('e3', { mode: 'selection' });
      h.seed.invitee('e3', 'p2');

      const item = (await list('p1')).get('e3');
      expect(item).toBeDefined();
      expect(item?.attendance?.tab ?? false).toBe(false);

      const res = await as('p1', 'GET', '/events/e3');
      expect(res.status).toBe(200);
      const one = (await res.json()) as EventListItemDto;
      expect(one.attendance?.tab ?? false).toBe(false);
    });

    it('un bureau admin non coach reçoit le seul indicateur d’états', async () => {
      seedLaunched('e1');
      h.seed.invitee('e1', 'p1', 'present');
      h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-12-20T18:00' });

      const items = await list('admin');

      expect(items.get('e1')?.attendance).toEqual({
        tab: false,
        answers: [],
        hasStatuses: true,
      });
      expect(items.get('e2')?.attendance).toEqual({
        tab: false,
        answers: [],
        hasStatuses: false,
      });
      const res = await as('admin', 'GET', '/events/e1');
      expect(((await res.json()) as EventListItemDto).attendance).toEqual({
        tab: false,
        answers: [],
        hasStatuses: true,
      });
    });
  });

  it('un évènement lancé déjà commencé signale ses états à l’éditeur', async () => {
    seedLaunched('past', {
      startsAt: '2026-12-01T09:00',
      launchedAt: '2026-11-24T09:00',
      frozenAt: '2026-12-01T09:00',
    });
    h.seed.invitee('past', 'p1', 'present');

    expect((await list('coach')).get('past')?.attendance?.hasStatuses).toBe(
      true,
    );
    const res = await as('coach', 'GET', '/events/past');
    expect(
      ((await res.json()) as EventListItemDto).attendance?.hasStatuses,
    ).toBe(true);
    const tab = await as('coach', 'GET', '/events/past/presences');
    expect(
      ((await tab.json()) as { summary: { hasStatuses: boolean } }).summary
        .hasStatuses,
    ).toBe(true);
  });

  describe('création', () => {
    it('créé à moins de N jours, l’évènement convoque aussitôt ; à plus de N jours, personne', async () => {
      const soon = await as('coach', 'POST', '/events', body());
      expect(soon.status).toBe(201);
      await h.flush();
      expect(outbox()).toEqual([
        ['dad', 'convocation'],
        ['p1', 'convocation'],
        ['p2', 'convocation'],
        ['teen', 'convocation'],
      ]);

      clearOutbox();
      const later = await as(
        'coach',
        'POST',
        '/events',
        body({ startsAt: '2026-12-20T18:00' }),
      );
      expect(later.status).toBe(201);
      await h.flush();
      expect(outbox()).toEqual([]);
    });

    it('créé avec un délai de 0 jour, l’évènement convoque aussitôt', async () => {
      const res = await as(
        'coach',
        'POST',
        '/events',
        body({ startsAt: '2026-12-20T18:00', inviteLeadDays: 0 }),
      );
      expect(res.status).toBe(201);
      await h.flush();

      expect(outbox()).toEqual([
        ['dad', 'convocation'],
        ['p1', 'convocation'],
        ['p2', 'convocation'],
        ['teen', 'convocation'],
      ]);
    });

    it('le créateur invité reçoit sa propre convocation', async () => {
      coachPlayer();

      expect((await as('cp', 'POST', '/events', body())).status).toBe(201);
      await h.flush();

      expect(outbox()).toEqual([
        ['cp', 'convocation'],
        ['dad', 'convocation'],
        ['p1', 'convocation'],
        ['p2', 'convocation'],
        ['teen', 'convocation'],
      ]);
    });

    it('le créateur invité reçoit en une notification sa convocation et celles lancées par la même passe', async () => {
      coachPlayer();
      // Due since 30 November, not launched yet: the next pass launches it.
      h.seed.event({ id: 'other', teamId: 't1', startsAt: '2026-12-07T18:00' });

      expect((await as('cp', 'POST', '/events', body())).status).toBe(201);
      await h.flush();

      expect(titles()).toContainEqual(['cp', '2 convocations']);
      expect(h.outbox().filter((o) => o.userId === 'cp')).toHaveLength(1);
    });

    it('une série créée par un coach joueur le convoque à ses séances lancées', async () => {
      coachPlayer();

      const res = await as('cp', 'POST', '/events/series', {
        ...body({ startsAt: '2026-12-02T18:00' }),
        until: '2026-12-09',
        weekdays: [3],
      });
      expect(res.status).toBe(201);
      await h.flush();

      expect(titles()).toContainEqual(['cp', 'Convocation']);
      expect(titles()).toContainEqual(['p1', 'Convocation']);
    });

    it('un bureau admin non coach règle le délai mais pas la sélection', async () => {
      const created = await as(
        'admin',
        'POST',
        '/events',
        body({ startsAt: '2026-12-20T18:00', inviteLeadDays: 3 }),
      );
      expect(created.status).toBe(201);
      const { event } = (await created.json()) as { event: EventDto };
      expect(event.invitation.leadDays).toBe(3);

      const updated = await as(
        'admin',
        'PUT',
        `/events/${event.id}`,
        body({ startsAt: '2026-12-20T18:00', inviteLeadDays: 5 }),
      );
      expect(updated.status).toBe(200);
      expect(
        ((await updated.json()) as { event: EventDto }).event.invitation
          .leadDays,
      ).toBe(5);

      const selection = await as(
        'admin',
        'POST',
        '/events',
        body({ inviteesMode: 'selection', inviteeIds: ['p1'] }),
      );
      expect(selection.status).toBe(403);
      expect(await code(selection)).toBe('FORBIDDEN');
      const mode = await as(
        'admin',
        'PUT',
        `/events/${event.id}`,
        body({ startsAt: '2026-12-20T18:00', inviteesMode: 'team' }),
      );
      expect(mode.status).toBe(403);
      expect(await code(mode)).toBe('FORBIDDEN');
    });

    it('une sélection hors de l’équipe est refusée à la création', async () => {
      const res = await as(
        'coach',
        'POST',
        '/events',
        body({ inviteesMode: 'selection', inviteeIds: ['p1', 'p3'] }),
      );
      expect(res.status).toBe(400);
      expect(h.db.prepare('SELECT COUNT(*) AS n FROM events').get()).toEqual({
        n: 0,
      });
    });

    it('une série créée avec une sélection l’applique à chaque séance', async () => {
      // Daily at 09:30 from 2 to 15 December, invited 8 days ahead: the
      // sessions up to 9 December are already due.
      const res = await as(
        'coach',
        'POST',
        '/events/series',
        body({
          startsAt: '2026-12-02T09:30',
          endsAt: '2026-12-02T10:30',
          inviteLeadDays: 8,
          inviteesMode: 'selection',
          inviteeIds: ['p1', 'kid'],
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          until: '2026-12-15',
        }),
      );
      expect(res.status).toBe(201);

      const perSession = h.db
        .prepare(
          `SELECT e.invitees_mode AS mode, group_concat(ei.user_id) AS ids
           FROM events e LEFT JOIN event_invitees ei ON ei.event_id = e.id
           GROUP BY e.id`,
        )
        .all()
        .map((r) => [r['mode'], String(r['ids']).split(',').sort().join(',')]);
      expect(perSession).toHaveLength(14);
      expect(new Set(perSession.map((r) => r.join('|')))).toEqual(
        new Set(['selection|kid,p1']),
      );

      await h.flush();
      expect(titles()).toEqual([
        ['dad', '8 convocations'],
        ['p1', '8 convocations'],
      ]);
    });
  });

  describe('modification', () => {
    it('reporter un évènement lancé notifie les invités et garde les réponses par défaut', async () => {
      seedLaunched('e1');
      h.seed.invitee('e1', 'p1', 'present');

      const res = await as(
        'coach',
        'PUT',
        '/events/e1',
        body({ startsAt: '2026-12-06T18:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(outbox()).toEqual([
        ['dad', 'evenement-modifie'],
        ['p1', 'evenement-modifie'],
        ['p2', 'evenement-modifie'],
        ['teen', 'evenement-modifie'],
      ]);
      expect(rows('e1')).toEqual([['p1', 'present']]);
      expect(column('e1', 'reminder_at')).toBe(
        reminderAt(LAUNCHED, '2026-12-06T18:00'),
      );
      expect(column('e1', 'launched_at')).toBe(LAUNCHED);
    });

    it('un report qui rend la relance échue la solde : « modifié » seul, aucune relance ensuite', async () => {
      seedLaunched('e1');
      h.seed.invitee('e1', 'p1', 'present');

      const res = await as(
        'coach',
        'PUT',
        '/events/e1',
        body({ startsAt: '2026-12-02T18:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(outbox()).toEqual([
        ['dad', 'evenement-modifie'],
        ['p1', 'evenement-modifie'],
        ['p2', 'evenement-modifie'],
        ['teen', 'evenement-modifie'],
      ]);
      expect(column('e1', 'reminder_at')).toBe('2026-11-30T18:00');
      expect(column('e1', 'reminder_sent_at')).toBe('2026-12-01T10:00');
    });

    it('un report qui laisse la relance à venir la reprogramme sans la solder', async () => {
      seedLaunched('e1');

      await as(
        'coach',
        'PUT',
        '/events/e1',
        body({ startsAt: '2026-12-06T18:00' }),
      );
      await h.flush();

      expect(column('e1', 'reminder_sent_at')).toBeNull();
    });

    it('reporter avec remise à zéro vide tous les états', async () => {
      seedLaunched('e1');
      h.db.exec(
        `UPDATE events SET reminder_at = '2026-12-01T06:00', reminder_sent_at = '2026-12-01T06:00' WHERE id = 'e1'`,
      );
      h.seed.invitee('e1', 'p1', 'present');
      h.seed.invitee('e1', 'p2', 'absent', true);

      const res = await as(
        'coach',
        'PUT',
        '/events/e1',
        body({ startsAt: '2026-12-06T18:00', responses: 'reset' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(rows('e1')).toEqual([
        ['p1', null],
        ['p2', null],
      ]);
      expect(column('e1', 'reminder_at')).toBe('2026-12-01T06:00');
      expect(column('e1', 'reminder_sent_at')).toBe('2026-12-01T06:00');
      expect(outbox().every(([, type]) => type === 'evenement-modifie')).toBe(
        true,
      );
    });

    it('la remise à zéro d’un report date les lignes effacées', async () => {
      seedLaunched('e1');
      h.seed.invitee('e1', 'p1', 'present');
      h.db.exec(
        `UPDATE event_invitees SET updated_at = '2026-11-29T08:00:00.000Z' WHERE event_id = 'e1'`,
      );

      await as(
        'coach',
        'PUT',
        '/events/e1',
        body({ startsAt: '2026-12-06T18:00', responses: 'reset' }),
      );

      expect(
        h.db
          .prepare(
            'SELECT updated_at AS at FROM event_invitees WHERE event_id = ?',
          )
          .get('e1'),
      ).not.toEqual({ at: '2026-11-29T08:00:00.000Z' });
    });

    it('changer le titre, les notes ou privé ne notifie ni ne remet à zéro, même demandé', async () => {
      seedLaunched('e1');
      h.seed.invitee('e1', 'p1', 'present');

      const res = await as(
        'coach',
        'PUT',
        '/events/e1',
        body({
          title: 'Séance vidéo',
          notes: 'Salle B',
          isPrivate: true,
          responses: 'reset',
        }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(outbox()).toEqual([]);
      expect(rows('e1')).toEqual([['p1', 'present']]);
    });

    it('avant le lancement ou après le début, une modification garde les états sans notifier', async () => {
      h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-12-20T18:00' });
      h.seed.invitee('e2', 'p1', 'present', true);
      seedLaunched('past', {
        startsAt: '2026-12-01T09:00',
        launchedAt: '2026-11-24T09:00',
        frozenAt: '2026-12-01T09:00',
      });
      h.seed.invitee('past', 'p1', 'absent', true);

      const before = await as(
        'coach',
        'PUT',
        '/events/e2',
        body({ startsAt: '2026-12-21T18:00', responses: 'reset' }),
      );
      const after = await as(
        'coach',
        'PUT',
        '/events/past',
        body({
          startsAt: '2026-12-01T09:00',
          location: 'Stade',
          responses: 'reset',
        }),
      );
      expect([before.status, after.status]).toEqual([200, 200]);
      await h.flush();

      expect(outbox()).toEqual([]);
      expect(rows('e2')).toEqual([['p1', 'present']]);
      expect(rows('past')).toEqual([['p1', 'absent']]);
    });

    it('ramener la date dans le passé avant le lancement : jamais lancé, figé', async () => {
      h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-12-20T18:00' });

      const res = await as(
        'coach',
        'PUT',
        '/events/e2',
        body({ startsAt: '2026-11-30T18:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(column('e2', 'launched_at')).toBeNull();
      expect(column('e2', 'invitees_frozen_at')).not.toBeNull();
      expect(outbox()).toEqual([]);
    });

    it('reporter dans le futur un évènement lancé et commencé : la liste figée est prévenue, la remise à zéro s’applique', async () => {
      seedLaunched('past', {
        startsAt: '2026-12-01T09:00',
        launchedAt: '2026-11-24T09:00',
        frozenAt: '2026-12-01T09:00',
      });
      h.seed.invitee('past', 'p1', 'present');
      h.seed.invitee('past', 'p2', 'absent');

      const res = await as(
        'coach',
        'PUT',
        '/events/past',
        body({ startsAt: '2026-12-08T18:00', responses: 'reset' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(outbox()).toEqual([
        ['p1', 'evenement-modifie'],
        ['p2', 'evenement-modifie'],
      ]);
      expect(rows('past')).toEqual([
        ['p1', null],
        ['p2', null],
      ]);
      expect(column('past', 'invitees_frozen_at')).toBe('2026-12-01T09:00');
    });

    it('corriger vers le futur la date passée d’un évènement jamais lancé : dégelé, puis lancé sur l’équipe', async () => {
      h.seed.event({
        id: 'e2',
        teamId: 't1',
        startsAt: '2026-11-30T18:00',
        frozenAt: '2026-12-01T09:00',
      });
      h.seed.invitee('e2', 'p1');
      h.seed.invitee('e2', 'p2');

      const res = await as(
        'coach',
        'PUT',
        '/events/e2',
        body({ startsAt: '2026-12-06T18:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(column('e2', 'invitees_frozen_at')).toBeNull();
      expect(column('e2', 'launched_at')).not.toBeNull();
      expect(outbox()).toEqual([
        ['dad', 'convocation'],
        ['p1', 'convocation'],
        ['p2', 'convocation'],
        ['teen', 'convocation'],
      ]);
    });

    it('corriger vers le futur un évènement figé en sélection : un joueur parti de l’équipe sort de la liste, sans convocation', async () => {
      h.seed.event({
        id: 'e2',
        teamId: 't1',
        startsAt: '2026-11-30T18:00',
        mode: 'selection',
        frozenAt: '2026-12-01T09:00',
      });
      h.seed.invitee('e2', 'p1');
      // p3 was selected, then left U15 after the freeze.
      h.seed.invitee('e2', 'p3', 'present');

      const res = await as(
        'coach',
        'PUT',
        '/events/e2',
        body({ startsAt: '2026-12-06T18:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(rows('e2')).toEqual([['p1', null]]);
      expect(outbox()).toEqual([['p1', 'convocation']]);
    });

    it('reporter dans le futur un évènement lancé et figé : un joueur parti de l’équipe sort de la liste, sans avis', async () => {
      seedLaunched('past', {
        startsAt: '2026-12-01T09:00',
        launchedAt: '2026-11-24T09:00',
        frozenAt: '2026-12-01T09:00',
      });
      h.seed.invitee('past', 'p1', 'present');
      h.seed.invitee('past', 'p3', 'absent');

      const res = await as(
        'coach',
        'PUT',
        '/events/past',
        body({ startsAt: '2026-12-08T18:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(rows('past')).toEqual([['p1', 'present']]);
      expect(outbox()).toEqual([['p1', 'evenement-modifie']]);
    });

    it('changer d’équipe un évènement lancé : anciens prévenus, nouveaux convoqués, états effacés, mode équipe', async () => {
      seedLaunched('e1', { mode: 'selection' });
      h.seed.invitee('e1', 'p1', 'present');
      h.seed.invitee('e1', 'p2', 'absent');

      const res = await as('both', 'PUT', '/events/e1', body({ teamId: 't2' }));
      expect(res.status).toBe(200);
      await h.flush();

      expect(outbox()).toEqual([
        ['p1', 'convocation-retiree'],
        ['p2', 'convocation-retiree'],
        ['p3', 'convocation'],
      ]);
      const bodies = new Map(
        h.outbox().map((o) => [o.userId, o.notification.body]),
      );
      expect(bodies.get('p1')).toContain('U15');
      expect(bodies.get('p3')).toContain('U12');
      expect(rows('e1')).toEqual([]);
      expect(column('e1', 'invitees_mode')).toBe('team');
    });

    it('changer d’équipe un évènement commencé : figé sur la nouvelle équipe, sans notification', async () => {
      seedLaunched('past', {
        startsAt: '2026-12-01T09:00',
        launchedAt: '2026-11-24T09:00',
        frozenAt: '2026-12-01T09:00',
      });
      h.seed.invitee('past', 'p1', 'present');
      h.seed.invitee('past', 'p2');

      const res = await as(
        'both',
        'PUT',
        '/events/past',
        body({ teamId: 't2', startsAt: '2026-12-01T09:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(rows('past')).toEqual([['p3', null]]);
      expect(column('past', 'invitees_frozen_at')).not.toBeNull();
      expect(outbox()).toEqual([]);
    });

    it('sur un évènement commencé, le mode transmis est ignoré', async () => {
      seedLaunched('past', {
        startsAt: '2026-12-01T09:00',
        launchedAt: '2026-11-24T09:00',
        frozenAt: '2026-12-01T09:00',
      });
      h.seed.invitee('past', 'p1', 'present');

      const res = await as(
        'coach',
        'PUT',
        '/events/past',
        body({
          startsAt: '2026-12-01T09:00',
          location: 'Stade',
          inviteesMode: 'team',
        }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(column('past', 'location')).toBe('Stade');
      expect(rows('past')).toEqual([['p1', 'present']]);
      expect(outbox()).toEqual([]);
    });

    it('ramener dans le passé avant le lancement avec une sélection : sélection ignorée, jamais lancé, figé', async () => {
      h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-12-20T18:00' });

      const res = await as(
        'coach',
        'PUT',
        '/events/e2',
        body({
          startsAt: '2026-11-30T18:00',
          inviteesMode: 'selection',
          inviteeIds: ['p1'],
        }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(column('e2', 'launched_at')).toBeNull();
      expect(column('e2', 'invitees_frozen_at')).not.toBeNull();
      expect(column('e2', 'invitees_mode')).toBe('team');
      // Frozen on the whole team, not on the ignored selection.
      expect(rows('e2').map(([userId]) => userId)).toEqual([
        'kid',
        'p1',
        'p2',
        'teen',
      ]);
      expect(outbox()).toEqual([]);
    });

    it('reporter un évènement lancé avec une sélection : seul « modifié » part, la sélection reste', async () => {
      seedLaunched('e1', { mode: 'selection' });
      h.seed.invitee('e1', 'p1', 'present');
      h.seed.invitee('e1', 'p2');

      const res = await as(
        'coach',
        'PUT',
        '/events/e1',
        body({
          startsAt: '2026-12-06T18:00',
          inviteesMode: 'selection',
          inviteeIds: ['p1'],
        }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(outbox()).toEqual([
        ['p1', 'evenement-modifie'],
        ['p2', 'evenement-modifie'],
      ]);
      expect(rows('e1')).toEqual([
        ['p1', 'present'],
        ['p2', null],
      ]);
    });

    it('sans champ d’invités, un évènement en sélection garde son mode et ses lignes', async () => {
      h.seed.event({
        id: 'e2',
        teamId: 't1',
        startsAt: '2026-12-20T18:00',
        mode: 'selection',
      });
      h.seed.invitee('e2', 'p1');

      const res = await as(
        'coach',
        'PUT',
        '/events/e2',
        body({ startsAt: '2026-12-21T18:00' }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(column('e2', 'invitees_mode')).toBe('selection');
      expect(rows('e2')).toEqual([['p1', null]]);
    });
  });

  describe('l’auteur est notifié comme les autres invités', () => {
    beforeEach(() => coachPlayer());

    it.each([
      [
        'report',
        'evenement-modifie',
        () =>
          as('cp', 'PUT', '/events/e1', body({ startsAt: '2026-12-06T18:00' })),
      ],
      [
        'suppression',
        'evenement-annule',
        () => as('cp', 'DELETE', '/events/e1'),
      ],
      [
        'retrait de sa propre ligne',
        'convocation-retiree',
        () =>
          as('cp', 'PUT', '/events/e1/presences/invites', {
            mode: 'selection',
            inviteeIds: ['p1'],
          }),
      ],
    ])('%s', async (_label, type, act) => {
      seedLaunched('e1');

      expect((await act()).ok).toBe(true);
      await h.flush();

      expect(outbox()).toContainEqual(['cp', type]);
    });

    it('suppression des séances suivantes', async () => {
      seedSeries('s1', ['2026-12-02', '2026-12-03'], [true, true]);

      expect((await as('cp', 'DELETE', '/events/s1-0/suivantes')).status).toBe(
        200,
      );
      await h.flush();

      expect(titles()).toContainEqual(['cp', '2 évènements annulés']);
    });

    it('auteur non invité : rien pour lui', async () => {
      seedLaunched('e1');

      expect((await as('coach', 'DELETE', '/events/e1')).status).toBe(204);
      await h.flush();

      expect(outbox().map(([userId]) => userId)).not.toContain('coach');
      expect(outbox()).toContainEqual(['cp', 'evenement-annule']);
    });
  });

  describe('suppression', () => {
    it('supprimer un évènement lancé à venir notifie les invités ; un évènement non lancé ou passé, personne', async () => {
      seedLaunched('e1');
      h.seed.event({ id: 'e2', teamId: 't1', startsAt: '2026-12-20T18:00' });
      seedLaunched('past', {
        startsAt: '2026-12-01T09:00',
        launchedAt: '2026-11-24T09:00',
      });

      expect((await as('coach', 'DELETE', '/events/e2')).status).toBe(204);
      expect((await as('coach', 'DELETE', '/events/past')).status).toBe(204);
      await h.flush();
      expect(outbox()).toEqual([]);

      expect((await as('coach', 'DELETE', '/events/e1')).status).toBe(204);
      await h.flush();
      expect(outbox()).toEqual([
        ['dad', 'evenement-annule'],
        ['p1', 'evenement-annule'],
        ['p2', 'evenement-annule'],
        ['teen', 'evenement-annule'],
      ]);
    });
  });

  describe('séries', () => {
    const DATES = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];

    it('cette séance et les suivantes : un seul choix, une notification par destinataire', async () => {
      seedSeries('s1', DATES, [true, true, true, true]);
      DATES.forEach((_, i) => h.seed.invitee(`s1-${i}`, 'p1', 'present'));
      h.seed.invitee('s1-0', 'p2', 'absent');

      const res = await as(
        'coach',
        'PUT',
        '/events/s1-0/suivantes',
        body({
          startsAt: '2026-12-02T19:00',
          endsAt: '2026-12-02T20:00',
          isPrivate: false,
          responses: 'reset',
        }),
      );
      expect(res.status).toBe(200);
      expect(((await res.json()) as { count: number }).count).toBe(4);
      await h.flush();

      expect(titles()).toEqual([
        ['dad', '4 évènements modifiés'],
        ['p1', '4 évènements modifiés'],
        ['p2', '4 évènements modifiés'],
        ['teen', '4 évènements modifiés'],
      ]);
      expect(
        h.db
          .prepare(
            'SELECT COUNT(*) AS n FROM event_invitees WHERE status IS NOT NULL',
          )
          .get(),
      ).toEqual({ n: 0 });
      expect(column('s1-1', 'reminder_at')).toBe(
        reminderAt(SERIES_LAUNCHED, '2026-12-03T19:00'),
      );
    });

    it('cette séance et les suivantes : avis de la route et lancements de la passe partent en une notification par destinataire', async () => {
      seedSeries(
        's6',
        ['2026-12-02', '2026-12-09', '2026-12-16'],
        [true, false, false],
      );

      const res = await as(
        'coach',
        'PUT',
        '/events/s6-0/suivantes',
        body({
          startsAt: '2026-12-02T19:00',
          endsAt: '2026-12-02T20:00',
          isPrivate: false,
          inviteLeadDays: 14,
        }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      // s6-0 changed (launched), s6-1 launched by the new lead: one each.
      expect(column('s6-1', 'launched_at')).not.toBeNull();
      expect(titles()).toEqual([
        ['dad', '2 évènements modifiés'],
        ['p1', '2 évènements modifiés'],
        ['p2', '2 évènements modifiés'],
        ['teen', '2 évènements modifiés'],
      ]);
    });

    it('cette séance et les suivantes : une écriture qui échoue n’écrit rien, le nouvel essai notifie', async () => {
      seedSeries('s5', DATES.slice(0, 2), [true, true]);
      h.seed.invitee('s5-0', 'p1', 'present');
      h.db.exec(
        `CREATE TRIGGER fail_reset BEFORE UPDATE ON event_invitees BEGIN SELECT RAISE(ABORT, 'boom'); END`,
      );
      const change = body({
        startsAt: '2026-12-02T19:00',
        endsAt: '2026-12-02T20:00',
        isPrivate: false,
        responses: 'reset',
      });

      const failed = await as('coach', 'PUT', '/events/s5-0/suivantes', change);
      expect(failed.status).toBe(500);
      expect(column('s5-0', 'starts_at')).toBe('2026-12-02T18:00');

      h.db.exec('DROP TRIGGER fail_reset');
      const retried = await as(
        'coach',
        'PUT',
        '/events/s5-0/suivantes',
        change,
      );
      expect(retried.status).toBe(200);
      await h.flush();

      expect(rows('s5-0')).toEqual([['p1', null]]);
      expect(titles()).toEqual([
        ['dad', '2 évènements modifiés'],
        ['p1', '2 évènements modifiés'],
        ['p2', '2 évènements modifiés'],
        ['teen', '2 évènements modifiés'],
      ]);
    });

    it('cette séance et les suivantes : une relance rendue échue est soldée par « modifié »', async () => {
      seedLaunched('s3-0', { startsAt: '2026-12-04T18:00', seriesId: 's3' });

      const res = await as(
        'coach',
        'PUT',
        '/events/s3-0/suivantes',
        body({
          startsAt: '2026-12-04T00:30',
          endsAt: '2026-12-04T01:30',
          isPrivate: false,
        }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(outbox().every(([, type]) => type === 'evenement-modifie')).toBe(
        true,
      );
      expect(outbox().map(([userId]) => userId)).toEqual([
        'dad',
        'p1',
        'p2',
        'teen',
      ]);
      expect(column('s3-0', 'reminder_at')).toBe('2026-12-01T09:15');
      expect(column('s3-0', 'reminder_sent_at')).toBe('2026-12-01T10:00');
    });

    it('cette séance et les suivantes applique délai, mode et sélection aux seules séances non lancées', async () => {
      seedSeries(
        's2',
        ['2026-12-03', '2026-12-17', '2026-12-24'],
        [true, false, false],
      );

      const res = await as(
        'coach',
        'PUT',
        '/events/s2-0/suivantes',
        body({
          startsAt: '2026-12-03T18:00',
          isPrivate: false,
          inviteLeadDays: 3,
          inviteesMode: 'selection',
          inviteeIds: ['p1'],
        }),
      );
      expect(res.status).toBe(200);
      await h.flush();

      expect(column('s2-0', 'invite_lead_days')).toBe(7);
      expect(column('s2-0', 'invitees_mode')).toBe('team');
      expect(rows('s2-0')).toEqual([]);
      for (const id of ['s2-1', 's2-2']) {
        expect(column(id, 'invite_lead_days')).toBe(3);
        expect(column(id, 'invitees_mode')).toBe('selection');
        expect(rows(id)).toEqual([['p1', null]]);
      }
      expect(column('s2-1', 'invite_at')).toBe('2026-12-14T18:00');
      expect(outbox()).toEqual([]);
    });

    it('une sélection de séances par un non-coach est refusée', async () => {
      seedSeries('s2', ['2026-12-17', '2026-12-24'], [false, false]);

      const res = await as(
        'admin',
        'PUT',
        '/events/s2-0/suivantes',
        body({
          startsAt: '2026-12-17T18:00',
          isPrivate: false,
          inviteesMode: 'selection',
          inviteeIds: ['p1'],
        }),
      );
      expect(res.status).toBe(403);
      expect(column('s2-0', 'invitees_mode')).toBe('team');
    });

    it('supprimer plusieurs séances notifie une fois', async () => {
      seedSeries('s3', DATES.slice(0, 3), [true, true, true]);

      const res = await as('coach', 'DELETE', '/events/s3-0/suivantes');
      expect(res.status).toBe(200);
      await h.flush();

      expect(titles()).toEqual([
        ['dad', '3 évènements annulés'],
        ['p1', '3 évènements annulés'],
        ['p2', '3 évènements annulés'],
        ['teen', '3 évènements annulés'],
      ]);
    });

    it('/suivantes annonce si des réponses sont en jeu', async () => {
      seedSeries('s4', ['2026-12-03', '2026-12-20'], [true, false]);
      h.seed.invitee('s4-1', 'p1', 'present', true);
      const following = async () =>
        (await (
          await as('coach', 'GET', '/events/s4-0/suivantes')
        ).json()) as FollowingSessionsDto;

      expect((await following()).hasStatuses).toBe(false);
      h.seed.invitee('s4-0', 'p2', 'present');
      expect(await following()).toEqual({
        count: 2,
        firstStartsAt: '2026-12-03T18:00',
        lastStartsAt: '2026-12-20T18:00',
        hasStatuses: true,
      });
    });

    it('une modification de série tient sous 50 requêtes', async () => {
      const ids: string[] = [];
      for (let i = 1; i <= 30; i += 1) {
        const id = `q${String(i).padStart(2, '0')}`;
        ids.push(id);
        h.seed.account({ id, roles: ['joueur'], played: ['t1'] });
        h.seed.subscription(id);
      }
      const start = Date.UTC(2026, 11, 2);
      for (let day = 0; day < 367; day += 1) {
        const date = new Date(start + day * 86_400_000)
          .toISOString()
          .slice(0, 10);
        seedLaunched(`big-${day}`, {
          startsAt: `${date}T18:00`,
          seriesId: 'big',
          launchedAt: SERIES_LAUNCHED,
          reminderAt: reminderAt(SERIES_LAUNCHED, `${date}T18:00`),
        });
        h.seed.invitee(`big-${day}`, 'q01', 'present');
      }
      await h.loginAs('coach');
      const prepare = vi.spyOn(h.env.DB, 'prepare');

      const res = await h.request('/api/events/big-0/suivantes', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          body({
            startsAt: '2026-12-02T19:00',
            endsAt: '2026-12-02T20:00',
            isPrivate: false,
            responses: 'reset',
            inviteesMode: 'selection',
            inviteeIds: ids,
          }),
        ),
      });
      expect(res.status).toBe(200);
      await h.flush();

      expect(prepare.mock.calls.length).toBeLessThan(50);
      expect(titles().find(([userId]) => userId === 'q01')).toEqual([
        'q01',
        '367 évènements modifiés',
      ]);
    });
  });
});
