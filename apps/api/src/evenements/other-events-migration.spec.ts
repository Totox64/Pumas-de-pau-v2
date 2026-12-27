import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0027 on a populated database: it swaps
 * `events.team_id` and `events.type`, so every event column and every table
 * referencing `events` must come out unchanged.
 */
describe('migration 0027 — SQL réel sur une base peuplée', () => {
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
    db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all() as Record<
      string,
      unknown
    >[];
  const insertEvent = (id: string, type: string, teamId: string | null) =>
    db
      .prepare(
        `INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES (?, ?, ?, '2027-01-01T10:00', '2027-01-01T12:00')`,
      )
      .run(id, teamId, type);

  beforeEach(() => {
    db = migratedDatabase('0026_expense_reports_club.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02'),
        ('k', NULL, NULL, NULL, NULL, 'Léo', 'Bidegain', '2014-03-01');
      INSERT INTO events (id, team_id, type, title, starts_at, ends_at, series_id, invite_lead_days, invite_at, launched_at, invitees_mode) VALUES
        ('ev1', 't1', 'match', 'Derby', '2026-12-02T10:00', '2026-12-02T12:00', NULL, 12, '2026-11-20T10:00', '2026-11-20T10:05', 'selection'),
        ('ev2', 't1', 'entrainement', NULL, '2026-12-03T10:00', '2026-12-03T12:00', 's1', 30, '2026-11-03T10:00', NULL, 'team');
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
    for (const table of [...tables, 'events']) before[table] = rows(table);

    applyMigration(db, '0027_other_events.sql');
  });

  afterEach(() => {
    db.close();
  });

  it('chaque évènement garde toutes ses colonnes', () => {
    expect(rows('events')).toEqual(before['events']);
  });

  it('chaque table liée à events est peuplée et garde ses lignes', () => {
    expect(tables).toEqual(expect.arrayContaining(LINKED));
    for (const table of LINKED) {
      expect(before[table]).not.toEqual([]);
      expect(rows(table)).toEqual(
        table === 'event_invitees'
          ? before[table].map((row) => ({ ...(row as object), as_player: 0 }))
          : before[table],
      );
    }
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('accepte un « Autre » sans équipe, refuse les combinaisons interdites', () => {
    insertEvent('other', 'autre', null);
    for (const [id, type, teamId] of [
      ['match-without-team', 'match', null],
      ['training-without-team', 'entrainement', null],
      ['other-with-team', 'autre', 't1'],
      ['unknown-type', 'reunion', 't1'],
      ['unknown-type-without-team', 'reunion', null],
    ] as const) {
      expect(() => insertEvent(id, type, teamId), id).toThrow(
        /CHECK constraint failed/,
      );
    }
    expect(() => insertEvent('unknown-team', 'match', 'nope')).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it('les rôles invités excluent joueur ; le mode d’une équipe est borné', () => {
    insertEvent('other', 'autre', null);
    for (const role of ['coach', 'officiel', 'officiel-admin', 'bureau-admin'])
      db.prepare('INSERT INTO event_roles (event_id, role) VALUES (?, ?)').run(
        'other',
        role,
      );
    expect(() =>
      db.exec(
        `INSERT INTO event_roles (event_id, role) VALUES ('other', 'joueur')`,
      ),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      db.exec(
        `INSERT INTO event_teams (event_id, team_id, invitees_mode) VALUES ('other', 't1', 'all')`,
      ),
    ).toThrow(/CHECK constraint failed/);
  });

  it('supprimer un évènement efface ses équipes et ses rôles', () => {
    insertEvent('other', 'autre', null);
    db.exec(`
      INSERT INTO event_teams (event_id, team_id) VALUES ('other', 't1');
      INSERT INTO event_roles (event_id, role) VALUES ('other', 'coach');
      DELETE FROM events WHERE id = 'other';
    `);
    expect(rows('event_teams')).toEqual([]);
    expect(rows('event_roles')).toEqual([]);
  });

  it('aucune colonne temporaire, l’index par équipe est recréé', () => {
    const columns = (
      db.prepare('PRAGMA table_info(events)').all() as { name: string }[]
    ).map((column) => column.name);
    expect(columns.filter((name) => name.endsWith('_new'))).toEqual([]);
    const indexes = (
      db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
        .all() as { name: string }[]
    ).map((index) => index.name);
    expect(indexes).toEqual(
      expect.arrayContaining([
        'idx_events_team_starts',
        'idx_event_teams_team',
        'idx_event_roles_role',
      ]),
    );
  });
});
