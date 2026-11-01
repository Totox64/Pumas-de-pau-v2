import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { seriesOccurrences } from '@pumas/shared-contracts';
import { EventRepository } from './events';

/**
 * Runs the real series statements against a real SQLite database built from
 * the real `migrations/` files: the fake D1 re-implements them, so it cannot
 * detect an error in their `json_each` or date arithmetic (DT-053).
 */
const MIGRATIONS_DIR = new URL('../../../../migrations/', import.meta.url);

function migratedDatabase(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  for (const file of files) {
    db.exec(readFileSync(new URL(file, MIGRATIONS_DIR), 'utf8'));
  }
  return db;
}

/** The part of the D1 API that the series writes use, over real statements. */
function asD1(db: DatabaseSync): D1Database {
  return {
    batch: (statements: { run(): Promise<unknown> }[]) =>
      Promise.all(statements.map((statement) => statement.run())),
    prepare: (sql: string) => ({
      bind: (...params: SQLInputValue[]) => ({
        first: async () => db.prepare(sql).get(...params) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...params) }),
        run: async () => {
          const { changes } = db.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(changes) } };
        },
      }),
    }),
  } as unknown as D1Database;
}

interface SessionRow {
  id: string;
  series_id: string | null;
  team_id: string;
  type: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  meeting_at: string | null;
  location: string | null;
  notes: string | null;
  is_private: number;
}

const TRAINING = {
  teamId: 't1',
  type: 'entrainement',
  title: 'Séance',
  startsAt: '2026-09-02T18:00',
  endsAt: '2026-09-02T19:30',
  meetingAt: null,
  location: 'Bizanos',
  notes: 'Gants',
  isPrivate: true,
} as const;

describe('séries d’entraînements — requêtes réelles sur les migrations réelles', () => {
  let db: DatabaseSync;
  let events: EventRepository;

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
    `);
    events = new EventRepository(asD1(db));
  });

  afterEach(() => {
    db.close();
  });

  const rows = (): SessionRow[] =>
    db
      .prepare('SELECT * FROM events ORDER BY starts_at')
      .all() as unknown as SessionRow[];

  describe('createSeries', () => {
    it('crée toutes les séances en une seule instruction', async () => {
      const occurrences = seriesOccurrences(
        TRAINING,
        '2027-09-03',
        [0, 1, 2, 3, 4, 5, 6],
      );
      expect(occurrences).toHaveLength(367);

      const series = await events.createSeries(TRAINING, occurrences);

      const created = rows();
      expect(created).toHaveLength(367);
      expect(new Set(created.map((r) => r.series_id))).toEqual(
        new Set([series.seriesId]),
      );
      expect(new Set(created.map((r) => r.id)).size).toBe(367);
      expect(created.every((r) => r.type === 'entrainement')).toBe(true);
      expect(series).toEqual({
        seriesId: series.seriesId,
        count: 367,
        firstStartsAt: '2026-09-02T18:00',
        lastStartsAt: '2027-09-03T18:00',
      });
    });

    it('reprend les valeurs communes et celles de chaque séance', async () => {
      await events.createSeries(TRAINING, [
        {
          startsAt: '2026-09-02T23:00',
          endsAt: '2026-09-03T00:30',
          meetingAt: '2026-09-02T22:45',
        },
        {
          startsAt: '2026-09-09T23:00',
          endsAt: '2026-09-10T00:30',
          meetingAt: null,
        },
      ]);

      expect(rows()).toMatchObject([
        {
          team_id: 't1',
          title: 'Séance',
          location: 'Bizanos',
          notes: 'Gants',
          is_private: 1,
          starts_at: '2026-09-02T23:00',
          ends_at: '2026-09-03T00:30',
          meeting_at: '2026-09-02T22:45',
        },
        {
          starts_at: '2026-09-09T23:00',
          ends_at: '2026-09-10T00:30',
          meeting_at: null,
        },
      ]);
    });

    it('un évènement ordinaire garde une série nulle', async () => {
      await events.create(
        {
          teamId: 't1',
          type: 'entrainement',
          title: null,
          startsAt: '2026-09-02T18:00',
          endsAt: '2026-09-02T19:30',
          meetingAt: null,
          location: null,
          notes: null,
        },
        null,
      );
      expect(rows()[0].series_id).toBeNull();
    });
  });

  describe('portée « cette séance et les suivantes »', () => {
    const NEW_VALUES = {
      ...TRAINING,
      title: 'Nouvelle',
      startsAt: '2026-09-09T18:30',
      endsAt: '2026-09-09T20:00',
      meetingAt: '2026-09-09T18:15',
      location: 'Gymnase',
      notes: null,
      isPrivate: false,
    } as const;

    /** Three Wednesdays: September 2, 9 and 16. */
    async function threeWednesdays(): Promise<string> {
      const { seriesId } = await events.createSeries(
        TRAINING,
        seriesOccurrences(TRAINING, '2026-09-16', [3]),
      );
      return seriesId;
    }

    it('modifie la séance et les suivantes, chacune gardant son jour', async () => {
      const seriesId = await threeWednesdays();

      const count = await events.updateFollowing(
        seriesId,
        '2026-09-09T18:00',
        NEW_VALUES,
      );

      expect(count).toBe(2);
      expect(rows()).toMatchObject([
        {
          title: 'Séance',
          starts_at: '2026-09-02T18:00',
          ends_at: '2026-09-02T19:30',
          meeting_at: null,
          location: 'Bizanos',
          notes: 'Gants',
          is_private: 1,
        },
        {
          title: 'Nouvelle',
          starts_at: '2026-09-09T18:30',
          ends_at: '2026-09-09T20:00',
          meeting_at: '2026-09-09T18:15',
          location: 'Gymnase',
          notes: null,
          is_private: 0,
        },
        {
          title: 'Nouvelle',
          starts_at: '2026-09-16T18:30',
          ends_at: '2026-09-16T20:00',
          meeting_at: '2026-09-16T18:15',
        },
      ]);
    });

    it('conserve l’écart en jours de la fin et du rendez-vous, à travers un changement de mois', async () => {
      const { seriesId } = await events.createSeries(
        TRAINING,
        seriesOccurrences(TRAINING, '2026-09-30', [3]),
      );

      // Selected session: September 23. The gaps must land on September 30 too.
      await events.updateFollowing(seriesId, '2026-09-23T18:00', {
        ...NEW_VALUES,
        startsAt: '2026-09-23T23:00',
        endsAt: '2026-09-24T00:30',
        meetingAt: '2026-09-22T21:00',
      });

      expect(rows().at(-1)).toMatchObject({
        starts_at: '2026-09-30T23:00',
        ends_at: '2026-10-01T00:30',
        meeting_at: '2026-09-29T21:00',
      });
    });

    it('recule le rendez-vous d’un jour à travers un début de mois', async () => {
      const start = {
        ...TRAINING,
        startsAt: '2026-10-01T18:00',
        endsAt: '2026-10-01T19:30',
      };
      const { seriesId } = await events.createSeries(
        start,
        seriesOccurrences(start, '2026-10-08', [4]),
      );

      await events.updateFollowing(seriesId, '2026-10-08T18:00', {
        ...NEW_VALUES,
        startsAt: '2026-10-08T18:00',
        endsAt: '2026-10-08T19:30',
        meetingAt: '2026-10-07T20:00',
      });
      expect(rows()[1].meeting_at).toBe('2026-10-07T20:00');

      await events.updateFollowing(seriesId, '2026-10-01T18:00', {
        ...NEW_VALUES,
        startsAt: '2026-10-01T18:00',
        endsAt: '2026-10-01T19:30',
        meetingAt: '2026-09-30T20:00',
      });
      expect(rows()[0].meeting_at).toBe('2026-09-30T20:00');
      expect(rows()[1].meeting_at).toBe('2026-10-07T20:00');
    });

    it('vide le rendez-vous de toutes les séances concernées', async () => {
      const { seriesId } = await events.createSeries(
        { ...TRAINING, meetingAt: '2026-09-02T17:45' },
        seriesOccurrences(
          { ...TRAINING, meetingAt: '2026-09-02T17:45' },
          '2026-09-16',
          [3],
        ),
      );

      await events.updateFollowing(seriesId, '2026-09-09T18:00', {
        ...NEW_VALUES,
        meetingAt: null,
      });

      expect(rows().map((r) => r.meeting_at)).toEqual([
        '2026-09-02T17:45',
        null,
        null,
      ]);
    });

    it('écrase une retouche, ignore une séance sortie de la série', async () => {
      const seriesId = await threeWednesdays();
      const [, second, third] = rows();
      db.prepare('UPDATE events SET location = ? WHERE id = ?').run(
        'Retouche',
        third.id,
      );
      db.prepare(
        'UPDATE events SET series_id = NULL, location = ? WHERE id = ?',
      ).run('Sortie', second.id);

      await events.updateFollowing(seriesId, '2026-09-09T18:00', NEW_VALUES);

      const after = rows();
      expect(after[1].location).toBe('Sortie');
      expect(after[1].starts_at).toBe('2026-09-09T18:00');
      expect(after[2].location).toBe('Gymnase');
    });

    it('suit la date réelle d’une séance déplacée, qui garde son nouveau jour', async () => {
      const seriesId = await threeWednesdays();
      const [first, , third] = rows();
      // The first session moved after the selected one, the third before it.
      db.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run(
        '2026-09-20T18:00',
        first.id,
      );
      db.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run(
        '2026-09-03T18:00',
        third.id,
      );

      const count = await events.updateFollowing(
        seriesId,
        '2026-09-09T18:00',
        NEW_VALUES,
      );

      expect(count).toBe(2);
      const byId = new Map(rows().map((r) => [r.id, r]));
      expect(byId.get(first.id)).toMatchObject({
        starts_at: '2026-09-20T18:30',
        ends_at: '2026-09-20T20:00',
      });
      expect(byId.get(third.id)).toMatchObject({
        starts_at: '2026-09-03T18:00',
        location: 'Bizanos',
      });
    });

    it('supprime la séance et les suivantes, garde les précédentes', async () => {
      const seriesId = await threeWednesdays();

      const count = await events.deleteFollowing(seriesId, '2026-09-09T18:00');

      expect(count).toBe(2);
      expect(rows().map((r) => r.starts_at)).toEqual(['2026-09-02T18:00']);
    });

    it('résume le nombre de séances, la première et la dernière', async () => {
      const seriesId = await threeWednesdays();

      expect(
        await events.followingSessions(seriesId, '2026-09-09T18:00'),
      ).toEqual({
        count: 2,
        firstStartsAt: '2026-09-09T18:00',
        lastStartsAt: '2026-09-16T18:00',
      });
    });
  });
});
