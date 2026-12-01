import type { DatabaseSync } from 'node:sqlite';
import { migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0022 (DF-023, DT-068): constraints and the
 * delete rules (cascade, SET NULL, restrict) of the expense report tables.
 */
describe('migration 0022 — notes de frais, SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('coach', 'coach@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02'),
        ('payee', 'payee@x.fr', 'h', 's', 100, 'Paul', 'Sallaberry', '1990-01-01');
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES
        ('e1', 't1', 'match', '2026-05-01T10:00', '2026-05-01T12:00');
      INSERT INTO expense_reports (id, team_id, event_id, place, trip_date, payee_user_id, payee_name,
                                   created_by, created_by_name, total_cents, paid_on, paid_by, paid_by_name)
      VALUES ('r1', 't1', 'e1', 'Pau', '2026-05-01', 'payee', 'Paul Sallaberry',
              'coach', 'Sophie Bidegain', 3000, '2026-05-10', 'coach', 'Sophie Bidegain');
      INSERT INTO expense_report_lines (report_id, position, type, other_label, amount_cents, comment) VALUES
        ('r1', 0, 'fuel', NULL, 1000, NULL),
        ('r1', 1, 'other', 'Parking', 2000, 'Centre-ville');
      INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes)
      VALUES ('k1', 'r1', 'ticket', 'jpg', 1234);
    `);
  });

  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  const insertReport = (extra: string, value: string) =>
    `INSERT INTO expense_reports (id, team_id, place, trip_date, payee_name, created_by_name, total_cents${extra})
     VALUES ('rx', 't1', 'Pau', '2026-05-01', 'P', 'C', 100${value})`;

  it('refuse un total nul, un montant nul ou négatif, un type inconnu, un type other sans libellé, un libellé hors du type other, un format de ticket inconnu, une note payée sans nom du payeur', () => {
    const statements = [
      `INSERT INTO expense_reports (id, team_id, place, trip_date, payee_name, created_by_name, total_cents)
       VALUES ('rx', 't1', 'Pau', '2026-05-01', 'P', 'C', 0)`,
      `INSERT INTO expense_report_lines (report_id, position, type, amount_cents) VALUES ('r1', 5, 'fuel', 0)`,
      `INSERT INTO expense_report_lines (report_id, position, type, amount_cents) VALUES ('r1', 5, 'fuel', -1)`,
      `INSERT INTO expense_report_lines (report_id, position, type, amount_cents) VALUES ('r1', 5, 'meal', 100)`,
      `INSERT INTO expense_report_lines (report_id, position, type, amount_cents) VALUES ('r1', 5, 'other', 100)`,
      `INSERT INTO expense_report_lines (report_id, position, type, other_label, amount_cents) VALUES ('r1', 5, 'fuel', 'x', 100)`,
      `INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes) VALUES ('kx', 'r1', 't', 'gif', 10)`,
      `INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes) VALUES ('kx', 'r1', 't', 'jpg', 0)`,
      `UPDATE expense_reports SET paid_by_name = NULL WHERE id = 'r1'`,
      `UPDATE expense_reports SET paid_on = '2026-05-11', paid_by_name = NULL WHERE id = 'r1'`,
      insertReport(', paid_on', ", '2026-05-10'"),
    ];
    for (const sql of statements) {
      expect(() => db.exec(sql), sql).toThrow(/CHECK constraint failed/);
    }
  });

  it('supprimer la note supprime ses dépenses et ses tickets', () => {
    db.exec(`DELETE FROM expense_reports WHERE id = 'r1'`);
    expect(count('expense_report_lines')).toBe(0);
    expect(count('expense_report_tickets')).toBe(0);
  });

  it('supprimer un compte garde la note et ses noms, liens remis à NULL', () => {
    db.exec(`DELETE FROM users WHERE id IN ('coach', 'payee')`);
    expect(db.prepare('SELECT * FROM expense_reports').get()).toMatchObject({
      payee_user_id: null,
      created_by: null,
      paid_by: null,
      payee_name: 'Paul Sallaberry',
      created_by_name: 'Sophie Bidegain',
      paid_by_name: 'Sophie Bidegain',
    });
  });

  it('supprimer le match garde la note, sans lien', () => {
    db.exec(`DELETE FROM events WHERE id = 'e1'`);
    expect(db.prepare('SELECT event_id FROM expense_reports').get()).toEqual({
      event_id: null,
    });
  });

  it('refuse de supprimer une équipe qui porte une note', () => {
    expect(() => db.exec(`DELETE FROM teams WHERE id = 't1'`)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it('PRAGMA foreign_key_check', () => {
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
