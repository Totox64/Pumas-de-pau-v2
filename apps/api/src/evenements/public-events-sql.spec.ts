import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { publicEventsWindow } from '@pumas/shared-contracts';
import { EventRepository } from './events';

/**
 * Runs the real public listing query against a real SQLite database built from
 * the real `migrations/` files: the fake D1 re-implements that query, so it
 * cannot detect a change to its filter, window or sort (DT-051, DF-014).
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

/** The only part of the D1 API that `listPublic` uses, over a real statement. */
function asD1(db: DatabaseSync): D1Database {
  return {
    prepare: (sql: string) => ({
      bind: (...params: SQLInputValue[]) => ({
        all: async () => ({ results: db.prepare(sql).all(...params) }),
      }),
    }),
  } as unknown as D1Database;
}

const NOW = '2026-10-31T14:05';

describe('EventRepository.listPublic — requête réelle sur les migrations réelles', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES
        ('t1', 'c1', '12U'),
        ('t2', 'c1', 'Seniors');
    `);
  });

  afterEach(() => {
    db.close();
  });

  function addEvent(
    id: string,
    startsAt: string,
    over: { teamId?: string; isPrivate?: 0 | 1; notes?: string } = {},
  ) {
    db.prepare(
      `INSERT INTO events (id, team_id, type, title, starts_at, ends_at, location, notes, is_private)
       VALUES (?, ?, 'entrainement', NULL, ?, ?, 'Bizanos', ?, ?)`,
    ).run(
      id,
      over.teamId ?? 't1',
      startsAt,
      `${startsAt.slice(0, 10)}T23:59`,
      over.notes ?? null,
      over.isPrivate ?? 0,
    );
  }

  async function list() {
    const { from, to } = publicEventsWindow(NOW);
    return new EventRepository(asD1(db)).listPublic(from, to);
  }

  it('exclut un événement privé', async () => {
    addEvent('private', '2026-11-01T10:00', { isPrivate: 1 });
    addEvent('public', '2026-11-01T10:00');
    expect((await list()).map((e) => e.id)).toEqual(['public']);
  });

  it('inclut minuit du jour, un événement déjà commencé et 23:59 du 7e jour, exclut la veille et le 8e jour', async () => {
    addEvent('from', '2026-10-31T00:00');
    addEvent('started', '2026-10-31T14:04');
    addEvent('last', '2026-11-06T23:59');
    addEvent('yesterday', '2026-10-30T23:59');
    addEvent('day8', '2026-11-07T00:00');
    expect((await list()).map((e) => e.id)).toEqual([
      'from',
      'started',
      'last',
    ]);
  });

  it('trie par début puis nom d’équipe', async () => {
    addEvent('a-seniors', '2026-11-01T10:00', { teamId: 't2' });
    addEvent('b-12u', '2026-11-01T10:00', { teamId: 't1' });
    addEvent('z-early', '2026-11-01T08:00', { teamId: 't2' });
    expect((await list()).map((e) => e.id)).toEqual([
      'z-early',
      'b-12u',
      'a-seniors',
    ]);
  });

  it('projette les sept champs publics depuis les colonnes réelles', async () => {
    addEvent('x', '2026-11-01T10:00', { notes: 'secret' });
    expect(await list()).toEqual([
      {
        id: 'x',
        type: 'entrainement',
        title: 'Entraînement 12U',
        teamName: '12U',
        startsAt: '2026-11-01T10:00',
        endsAt: '2026-11-01T23:59',
        location: 'Bizanos',
      },
    ]);
  });
});
