import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import {
  CLAIM_DUE_OPENING,
  claimDueOpening,
  openIfDue,
  runOpeningPass,
} from './officials-opening';

/** The opening rule, over real SQLite. */
describe('ouverture des matchs aux officiels', () => {
  let h: SqliteHarness;

  /** 15 days before `START`, same time. */
  const DUE = '2027-02-05T14:00';
  const MINUTE_BEFORE = '2027-02-05T13:59';
  const START = '2027-02-20T14:00';

  const match = (
    id: string,
    startsAt = START,
    set: {
      validated?: boolean;
      arbitres?: number;
      leadDays?: number;
      locked?: boolean;
    } = {},
  ) => {
    h.seed.event({ id, teamId: 't1', type: 'match', startsAt });
    const arbitres = set.arbitres ?? 1;
    h.db
      .prepare(
        `INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, validated_at, open_lead_days, locked_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        arbitres,
        arbitres > 0 ? 1 : null,
        set.validated === false ? null : '2026-11-01T00:00:00.000Z',
        set.leadDays ?? 15,
        set.locked ? '2026-11-02T00:00:00.000Z' : null,
      );
  };
  const openedAt = (id: string) =>
    (
      h.db
        .prepare('SELECT opened_at FROM match_officials WHERE event_id = ?')
        .get(id) as { opened_at: string | null }
    ).opened_at;
  const move = (id: string, startsAt: string) =>
    h.db
      .prepare('UPDATE events SET starts_at = ? WHERE id = ?')
      .run(startsAt, id);
  const open = (id: string, now: string) => openIfDue(h.env.DB, id, now);
  const claim = (now: string) => claimDueOpening(h.env.DB, now);

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'Seniors 1');
  });

  describe('openIfDue', () => {
    it('ouvre à la minute de l’échéance, pas la minute d’avant', async () => {
      match('m1');
      expect(await open('m1', MINUTE_BEFORE)).toBe(false);
      expect(openedAt('m1')).toBeNull();
      expect(await open('m1', DUE)).toBe(true);
      expect(openedAt('m1')).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
    });

    it('échéance passée ou délai « tout de suite » : ouvre aussitôt', async () => {
      match('late');
      match('now', START, { leadDays: 0 });
      expect(await open('late', '2027-02-10T09:00')).toBe(true);
      expect(await open('now', '2026-12-28T09:00')).toBe(true);
    });

    it('second appel sans effet : la date d’ouverture reste', async () => {
      match('m1');
      await open('m1', DUE);
      h.db.exec(`UPDATE match_officials SET opened_at = 'first'`);
      expect(await open('m1', DUE)).toBe(false);
      expect(openedAt('m1')).toBe('first');
    });

    it.each([
      { name: 'besoin à valider', set: { validated: false, leadDays: 0 } },
      { name: 'besoin vide', set: { arbitres: 0, leadDays: 0 } },
      { name: 'liste verrouillée', set: { locked: true, leadDays: 0 } },
    ])('$name : ne s’ouvre pas', async ({ set }) => {
      match('m1', START, set);
      expect(await open('m1', DUE)).toBe(false);
      expect(await claim(DUE)).toBeNull();
      expect(openedAt('m1')).toBeNull();
    });

    it('un besoin de scoreurs seuls s’ouvre', async () => {
      match('m1', START, { arbitres: 0 });
      h.db.exec(
        `UPDATE match_officials SET scoreurs_count = 1, scoreurs_min_level = 1`,
      );
      expect(await open('m1', DUE)).toBe(true);
    });

    it('déverrouillé après l’échéance : s’ouvre', async () => {
      match('m1', START, { locked: true });
      expect(await open('m1', DUE)).toBe(false);
      h.db.exec(`UPDATE match_officials SET locked_at = NULL`);
      expect(await open('m1', DUE)).toBe(true);
    });

    it.each([START, '2027-02-21T09:00'])(
      'match commencé (%s) : ne s’ouvre plus, même « tout de suite »',
      async (now) => {
        match('m1', START, { leadDays: 0 });
        expect(await open('m1', now)).toBe(false);
        expect(await claim(now)).toBeNull();
      },
    );

    it('date déplacée avant l’ouverture : l’échéance suit', async () => {
      match('m1');
      move('m1', '2027-03-20T14:00');
      expect(await open('m1', DUE)).toBe(false);
      expect(await open('m1', '2027-03-05T14:00')).toBe(true);
    });

    it('date déplacée après l’ouverture : reste ouvert, sans nouvelle ouverture', async () => {
      match('m1');
      await open('m1', DUE);
      move('m1', '2027-06-20T14:00');
      expect(openedAt('m1')).not.toBeNull();
      expect(await claim('2027-06-05T14:00')).toBeNull();
    });
  });

  describe('claimDueOpening', () => {
    it('réclame un match dû à la fois, le plus proche d’abord, puis plus rien', async () => {
      match('second', '2027-02-19T14:00');
      match('first', '2027-02-18T14:00');
      match('later', '2027-06-20T14:00');
      expect(await claim(DUE)).toBe('first');
      expect(openedAt('second')).toBeNull();
      expect(await claim(DUE)).toBe('second');
      expect(await claim(DUE)).toBeNull();
      expect(openedAt('later')).toBeNull();
    });

    it('lit les matchs non ouverts par l’index partiel', () => {
      const plan = h.db
        .prepare(`EXPLAIN QUERY PLAN ${CLAIM_DUE_OPENING}`)
        .all(DUE, DUE)
        .map((r) => r['detail'] as string)
        .join('\n');
      expect(plan).toContain('idx_match_officials_unopened');
      expect(plan).not.toContain('idx_events_starts');
    });
  });

  describe('runOpeningPass', () => {
    /** 2027-02-05 14:00 club local time (winter: UTC+1). */
    const AT = new Date('2027-02-05T13:00:00.000Z');
    const pass = () => runOpeningPass(h.env, { now: AT });
    const official = (id: string) => {
      h.seed.account({ id, roles: ['officiel'] });
      h.db
        .prepare(
          `INSERT INTO user_diplomas (user_id, diploma) VALUES (?, 'AF2_B')`,
        )
        .run(id);
      h.seed.subscription(id);
    };
    const notified = () =>
      h.outbox().map(({ userId, notification }) => ({
        userId,
        type: notification.type,
        url: notification.url,
        buttons: notification.actions?.length ?? 0,
      }));
    const toFor = (eventId: string, userId: string) => ({
      userId,
      type: 'match-a-pourvoir',
      url: `/evenements?evenement=${eventId}`,
      buttons: 2,
    });

    it('un match dû par passe, chaque officiel éligible prévenu une seule fois, boutons compris', async () => {
      official('o1');
      official('o2');
      match('first', '2027-02-18T14:00');
      match('second', '2027-02-19T14:00');

      await pass();
      expect(openedAt('second')).toBeNull();
      expect(notified()).toEqual([toFor('first', 'o1'), toFor('first', 'o2')]);

      await pass();
      await pass();
      expect(notified()).toEqual([
        toFor('first', 'o1'),
        toFor('first', 'o2'),
        toFor('second', 'o1'),
        toFor('second', 'o2'),
      ]);
    });

    it('aucun match dû : ni ouverture ni notification', async () => {
      official('o1');
      match('m1', '2027-06-20T14:00');
      await pass();
      expect(openedAt('m1')).toBeNull();
      expect(notified()).toEqual([]);
    });
  });
});
