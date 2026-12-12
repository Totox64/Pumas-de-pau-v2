import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0024 on a populated database: it swaps the
 * `events.invite_lead_days` column to widen its CHECK, so every event column
 * and every table referencing `events` must come out unchanged.
 */
describe('migration 0024 — SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let tables: string[];
  const before: Record<string, unknown[]> = {};
  const LINKED = [
    'expense_reports',
    'event_invitees',
    'event_official_responses',
    'match_officials',
  ];

  const rows = (table: string) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();
  const events = () => db.prepare('SELECT * FROM events ORDER BY id').all();
  const insertEvent = (id: string, leadDays: number | null) =>
    leadDays === null
      ? db.exec(
          `INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES ('${id}', 't1', 'match', '2027-01-01T10:00', '2027-01-01T12:00')`,
        )
      : db.exec(
          `INSERT INTO events (id, team_id, type, starts_at, ends_at, invite_lead_days) VALUES ('${id}', 't1', 'match', '2027-01-01T10:00', '2027-01-01T12:00', ${leadDays})`,
        );

  beforeEach(() => {
    db = migratedDatabase('0023_user_contact_details.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02'),
        ('k', NULL, NULL, NULL, NULL, 'Léo', 'Bidegain', '2014-03-01');
      INSERT INTO events (id, team_id, type, starts_at, ends_at, invite_lead_days, invite_at, launched_at) VALUES
        ('ev0', 't1', 'match', '2026-12-01T10:00', '2026-12-01T12:00', 0, '2026-12-01T10:00', NULL),
        ('ev1', 't1', 'match', '2026-12-02T10:00', '2026-12-02T12:00', 12, '2026-11-20T10:00', '2026-11-20T10:05'),
        ('ev2', 't1', 'entrainement', '2026-12-03T10:00', '2026-12-03T12:00', 30, '2026-11-03T10:00', NULL);
      INSERT INTO event_official_responses (event_id, user_id, post, response) VALUES ('ev1', 'a', 'arbitre', 'present');
      INSERT INTO event_invitees (event_id, user_id, status) VALUES ('ev1', 'k', 'present');
      INSERT INTO expense_reports (id, team_id, event_id, place, trip_date, payee_user_id, payee_name, created_by_name, total_cents) VALUES ('r1', 't1', 'ev1', 'Bayonne', '2026-12-02', 'a', 'Sophie Bidegain', 'Sophie Bidegain', 1500);
      INSERT INTO match_officials (event_id, validated_by, validated_at) VALUES ('ev1', 'a', '2026-11-01T00:00:00.000Z');
    `);

    tables = (
      db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
        .all() as { name: string }[]
    )
      .map((row) => row.name)
      .filter((name) =>
        (
          db.prepare(`PRAGMA foreign_key_list(${name})`).all() as {
            table: string;
          }[]
        ).some((fk) => fk.table === 'events'),
      );
    for (const table of tables) before[table] = rows(table);
    before['events'] = events();

    applyMigration(db, '0024_invite_lead_days.sql');
  });

  afterEach(() => {
    db.close();
  });

  it('chaque évènement garde toutes ses colonnes, délai compris', () => {
    expect(events()).toEqual(before['events']);
    expect(
      events().map((e) => (e as { invite_lead_days: number }).invite_lead_days),
    ).toEqual([0, 12, 30]);
  });

  it('chaque table liée à events est peuplée et intacte', () => {
    expect(tables).toEqual(expect.arrayContaining(LINKED));
    for (const table of tables) {
      expect(before[table]).not.toEqual([]);
      expect(rows(table)).toEqual(before[table]);
    }
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('le délai accepte 365, refuse 366 et -1, vaut 7 par défaut', () => {
    insertEvent('ok', 365);
    expect(() => insertEvent('too-big', 366)).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertEvent('negative', -1)).toThrow(
      /CHECK constraint failed/,
    );
    insertEvent('default', null);
    expect(
      db
        .prepare(
          `SELECT invite_lead_days AS d FROM events WHERE id = 'default'`,
        )
        .get(),
    ).toEqual({ d: 7 });
  });

  it('une seule colonne invite_lead_days, aucune colonne temporaire', () => {
    const names = (
      db.prepare('PRAGMA table_info(events)').all() as { name: string }[]
    ).map((column) => column.name);
    expect(names.filter((name) => name === 'invite_lead_days')).toHaveLength(1);
    expect(names.filter((name) => name.includes('lead_days'))).toEqual([
      'invite_lead_days',
    ]);
  });

  it('index du lancement : idx_events_launch_due et idx_events_launch_now créés, idx_events_unlaunched supprimé', () => {
    const indexes = (
      db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
        .all() as { name: string }[]
    ).map((index) => index.name);
    expect(indexes).toEqual(
      expect.arrayContaining([
        'idx_events_launch_due',
        'idx_events_launch_now',
      ]),
    );
    expect(indexes).not.toContain('idx_events_unlaunched');
  });
});
