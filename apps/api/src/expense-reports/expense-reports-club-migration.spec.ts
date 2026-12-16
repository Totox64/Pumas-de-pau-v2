import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0026 on a populated database: it swaps the
 * `expense_reports.team_id` and `place` columns to make them optional, so
 * every report, line and ticket must come out unchanged.
 */
describe('migration 0026 — notes Club, SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let reportsBefore: Record<string, unknown>[];
  let linesBefore: unknown[];
  let ticketsBefore: unknown[];

  const reports = () =>
    db
      .prepare(
        `SELECT id, team_id, event_id, place, trip_date, payee_user_id, payee_name, created_by,
                created_by_name, total_cents, paid_on, paid_by, paid_by_name, exported_on,
                created_at, updated_at
         FROM expense_reports ORDER BY id`,
      )
      .all() as Record<string, unknown>[];
  const rows = (table: string) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();
  const columns = () =>
    (
      db.prepare('PRAGMA table_info(expense_reports)').all() as {
        name: string;
      }[]
    ).map((column) => column.name);

  const insert = (
    teamId: string | null,
    purpose: string | null,
    place: string | null,
    eventId: string | null = null,
  ) =>
    db
      .prepare(
        `INSERT INTO expense_reports (id, team_id, event_id, place, purpose, trip_date, payee_name, created_by_name, total_cents)
         VALUES ('rx', ?, ?, ?, ?, '2026-12-05', 'P', 'C', 100)`,
      )
      .run(teamId, eventId, place, purpose);

  beforeEach(() => {
    db = migratedDatabase('0025_invite_lead_days.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('coach', 'coach@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02'),
        ('payee', 'payee@x.fr', 'h', 's', 100, 'Paul', 'Sallaberry', '1990-01-01');
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES
        ('e1', 't1', 'match', '2026-12-01T10:00', '2026-12-01T12:00');
      INSERT INTO expense_reports (id, team_id, event_id, place, trip_date, payee_user_id, payee_name,
                                   created_by, created_by_name, total_cents, paid_on, paid_by, paid_by_name, exported_on)
      VALUES ('r1', 't1', 'e1', 'Bayonne', '2026-12-01', 'payee', 'Paul Sallaberry',
              'coach', 'Sophie Bidegain', 3000, '2026-12-10', 'coach', 'Sophie Bidegain', '2026-12-11'),
             ('r2', 't1', NULL, 'Pau', '2026-12-02', NULL, 'Jean', NULL, 'Sophie Bidegain', 500, NULL, NULL, NULL, NULL);
      INSERT INTO expense_report_lines (report_id, position, type, other_label, amount_cents, comment) VALUES
        ('r1', 0, 'fuel', NULL, 1000, NULL),
        ('r1', 1, 'other', 'Parking', 2000, 'Centre-ville'),
        ('r2', 0, 'fuel', NULL, 500, NULL);
      INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes)
      VALUES ('k1', 'r1', 'ticket', 'jpg', 1234);
    `);
    reportsBefore = reports();
    linesBefore = rows('expense_report_lines');
    ticketsBefore = rows('expense_report_tickets');

    applyMigration(db, '0026_expense_reports_club.sql');
  });

  afterEach(() => {
    db.close();
  });

  it('chaque note garde ses valeurs, purpose NULL ; lignes et tickets identiques', () => {
    expect(reportsBefore).toHaveLength(2);
    expect(reports()).toEqual(reportsBefore);
    expect(
      db.prepare('SELECT id, purpose FROM expense_reports ORDER BY id').all(),
    ).toEqual([
      { id: 'r1', purpose: null },
      { id: 'r2', purpose: null },
    ]);
    expect(rows('expense_report_lines')).toEqual(linesBefore);
    expect(rows('expense_report_tickets')).toEqual(ticketsBefore);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('accepte une note Club : team_id NULL, motif, lieu NULL', () => {
    insert(null, 'AG de ligue', null);
    expect(
      db
        .prepare(
          `SELECT team_id, purpose, place FROM expense_reports WHERE id = 'rx'`,
        )
        .get(),
    ).toEqual({ team_id: null, purpose: 'AG de ligue', place: null });
  });

  it('refuse une note Club sans motif, une note d’équipe avec motif, une note d’équipe sans lieu, une note Club avec match', () => {
    const attempts: [string, () => unknown][] = [
      ['Club sans motif', () => insert(null, null, null)],
      ['équipe avec motif', () => insert('t1', 'Motif', 'Pau')],
      ['équipe sans lieu', () => insert('t1', null, null)],
      ['Club avec match', () => insert(null, 'Motif', null, 'e1')],
    ];
    for (const [label, attempt] of attempts) {
      expect(attempt, label).toThrow(/CHECK constraint failed/);
    }
  });

  it('refuse une équipe inconnue et refuse de supprimer une équipe qui porte une note', () => {
    expect(() => insert('ghost', null, 'Pau')).toThrow(
      /FOREIGN KEY constraint failed/,
    );
    db.exec(`
      INSERT INTO teams (id, category_id, name) VALUES ('t2', 'c1', '15U');
      INSERT INTO expense_reports (id, team_id, place, trip_date, payee_name, created_by_name, total_cents, purpose)
      VALUES ('r3', 't2', 'Pau', '2026-12-03', 'P', 'C', 100, NULL);
    `);
    expect(() => db.exec(`DELETE FROM teams WHERE id = 't2'`)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it('idx_expense_reports_team existe sur (team_id, trip_date)', () => {
    const info = db
      .prepare(`PRAGMA index_info(idx_expense_reports_team)`)
      .all() as { name: string }[];
    expect(info.map((column) => column.name)).toEqual(['team_id', 'trip_date']);
  });

  it('une seule colonne team_id et place, aucune colonne temporaire', () => {
    const names = columns();
    expect(names.filter((name) => name === 'team_id')).toHaveLength(1);
    expect(names.filter((name) => name === 'place')).toHaveLength(1);
    expect(names.filter((name) => name.endsWith('_new'))).toEqual([]);
  });
});
