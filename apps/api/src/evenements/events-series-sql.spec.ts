import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { seriesOccurrences } from '@pumas/shared-contracts';
import { EventRepository } from './events';

/**
 * Runs the real series statements against a real SQLite database built from
 * the real `migrations/` files: the fake D1 re-implements them, so it cannot
 * detect an error in their `json_each` or date arithmetic (DT-052).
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
});
