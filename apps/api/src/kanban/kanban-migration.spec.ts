import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0030 on a populated database: constraints and
 * cascades of the Kanban tables.
 */
describe('migration 0030 — Kanban, SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let usersBefore: unknown[];

  const users = () => db.prepare('SELECT * FROM users ORDER BY id').all();
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  const insertTicket = (id: string, status: string) =>
    db
      .prepare(
        `INSERT INTO kanban_tickets (id, title, status, created_by) VALUES (?, 'T', ?, 'a')`,
      )
      .run(id, status);
  const insertFile = (format: string, size: number) =>
    db
      .prepare(
        `INSERT INTO kanban_files (id, ticket_id, file_name, format, size_bytes) VALUES ('fx', 't1', 'f', ?, ?)`,
      )
      .run(format, size);

  beforeEach(() => {
    db = migratedDatabase('0029_officials_opening.sql');
    db.exec(`
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Anne', 'Lacaze', '1987-07-02'),
        ('b', 'b@x.fr', 'h', 's', 100, 'Bruno', 'Dupouy', '1990-01-01');
    `);
    usersBefore = users();
    applyMigration(db, '0030_kanban.sql');
    insertTicket('t1', 'todo');
    db.exec(`
      INSERT INTO kanban_ticket_assignees (ticket_id, user_id) VALUES ('t1', 'a'), ('t1', 'b');
      INSERT INTO kanban_comments (id, ticket_id, author_id, body) VALUES ('c1', 't1', 'a', 'ok');
      INSERT INTO kanban_files (id, ticket_id, file_name, format, size_bytes) VALUES ('f1', 't1', 'a.pdf', 'pdf', 10);
    `);
  });

  afterEach(() => db.close());

  it('n’altère pas les comptes existants', () => {
    expect(users()).toEqual(usersBefore);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('donne une description vide et des instants UTC par défaut', () => {
    expect(db.prepare('SELECT * FROM kanban_tickets').get()).toMatchObject({
      description: '',
      created_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      moved_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
    });
  });

  it('admet les quatre colonnes et refuse toute autre', () => {
    for (const status of ['todo', 'doing', 'done', 'blocked']) {
      insertTicket(`s-${status}`, status);
    }
    expect(() => insertTicket('sx', 'archived')).toThrow(/CHECK/);
  });

  it('refuse un format ou une taille invalides', () => {
    expect(() => insertFile('webp', 10)).toThrow(/CHECK/);
    expect(() => insertFile('pdf', 0)).toThrow(/CHECK/);
    expect(() => insertFile('pdf', -1)).toThrow(/CHECK/);
    for (const format of 'jpg png pdf docx odt xlsx ods csv zip'.split(' ')) {
      insertFile(format, 1);
      db.exec(`DELETE FROM kanban_files WHERE id = 'fx'`);
    }
  });

  it('supprimer un ticket efface assignés, commentaires et fichiers', () => {
    db.exec(`DELETE FROM kanban_tickets WHERE id = 't1'`);
    expect(count('kanban_ticket_assignees')).toBe(0);
    expect(count('kanban_comments')).toBe(0);
    expect(count('kanban_files')).toBe(0);
    expect(count('users')).toBe(2);
  });

  it('supprimer un compte garde ses tickets et commentaires et retire ses assignations', () => {
    db.exec(`DELETE FROM users WHERE id = 'a'`);
    expect(db.prepare('SELECT created_by FROM kanban_tickets').all()).toEqual([
      { created_by: null },
    ]);
    expect(
      db.prepare('SELECT author_id, body FROM kanban_comments').all(),
    ).toEqual([{ author_id: null, body: 'ok' }]);
    expect(
      db.prepare('SELECT user_id FROM kanban_ticket_assignees').all(),
    ).toEqual([{ user_id: 'b' }]);
  });
});
