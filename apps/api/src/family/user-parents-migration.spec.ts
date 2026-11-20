import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0018 on a populated database: it rebuilds `users`,
 * a table referenced by many others, so a lost cascade or SET NULL would
 * silently delete data (DT-062).
 */
describe('migration 0018 — SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let tables: string[];
  const before: Record<string, unknown[]> = {};

  const rows = (table: string) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();

  beforeEach(() => {
    db = migratedDatabase('0017_password_reset.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number, category_id) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02', 12, 'c1'),
        ('b', 'b@x.fr', 'h', 's', 100, 'Paul', 'Sallaberry', '1990-01-01', NULL, NULL);
      INSERT INTO user_roles (user_id, role) VALUES ('a', 'bureau-admin');
      INSERT INTO user_teams (user_id, team_id) VALUES ('a', 't1');
      INSERT INTO user_diplomas (user_id, diploma) VALUES ('a', 'AF1');
      INSERT INTO user_guardians (user_id, position, first_name, last_name, phone) VALUES ('b', 1, 'Marie', 'Sallaberry', '0600000000');
      INSERT INTO password_reset_requests (user_id, requested_at) VALUES ('a', '2026-11-14T09:00:00.000Z');
      INSERT INTO password_reset_links (user_id, token_hash, expires_at, created_at) VALUES ('b', 'th', '2026-11-15T09:00:00.000Z', '2026-11-14T09:00:00.000Z');
      INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('e1', 'a', 'p', 'k');
      INSERT INTO push_outbox (endpoint, user_id, payload) VALUES ('e1', 'a', '{}');
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES ('ev1', 't1', 'match', '2026-12-01T10:00', '2026-12-01T12:00');
      INSERT INTO event_official_responses (event_id, user_id, post, response) VALUES ('ev1', 'a', 'arbitre', 'present');
      INSERT INTO match_officials (event_id, validated_by, validated_at) VALUES ('ev1', 'a', '2026-11-01T00:00:00.000Z');
    `);

    const referencing = (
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
        ).some((fk) => fk.table === 'users'),
      );
    tables = referencing.filter((name) => name !== 'user_guardians');
    expect(tables).toEqual(
      expect.arrayContaining([
        'user_roles',
        'user_teams',
        'user_diplomas',
        'password_reset_requests',
        'password_reset_links',
        'push_subscriptions',
        'push_outbox',
        'event_official_responses',
        'match_officials',
      ]),
    );
    for (const table of tables) before[table] = rows(table);
    expect(before['match_officials']).toEqual([
      expect.objectContaining({ validated_by: 'a' }),
    ]);

    applyMigration(db, '0018_user_parents.sql');
  });

  afterEach(() => {
    db.close();
  });

  it('conserve à l’identique chaque table liée à users', () => {
    for (const table of tables) expect(rows(table)).toEqual(before[table]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('supprime user_guardians et ne laisse aucune table de travail', () => {
    const names = (
      db.prepare(`SELECT name FROM sqlite_master`).all() as { name: string }[]
    ).map((row) => row.name);
    expect(names).not.toContain('user_guardians');
    expect(names).not.toContain('users_new');
    expect(names.filter((name) => name.startsWith('m18_'))).toEqual([]);
  });

  it('accepte un compte sans email ni mot de passe, plusieurs fois', () => {
    const insert = db.prepare(
      `INSERT INTO users (id, first_name, last_name, birth_date) VALUES (?, 'E', 'N', '2015-01-01')`,
    );
    insert.run('k1');
    insert.run('k2');
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({
      n: 4,
    });
  });

  it('refuse un email sans mot de passe et un mot de passe sans email', () => {
    expect(() =>
      db
        .prepare(
          `INSERT INTO users (id, email, first_name, last_name, birth_date) VALUES ('x', 'x@x.fr', 'E', 'N', '2015-01-01')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      db
        .prepare(
          `INSERT INTO users (id, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES ('y', 'h', 's', 1, 'E', 'N', '2015-01-01')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);
  });

  it('garde l’email unique parmi les comptes qui en ont un', () => {
    expect(() =>
      db
        .prepare(
          `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES ('z', 'a@x.fr', 'h', 's', 1, 'E', 'N', '1980-01-01')`,
        )
        .run(),
    ).toThrow(/UNIQUE constraint failed: users.email/);
  });

  it('refuse un compte parent de lui-même', () => {
    expect(() =>
      db
        .prepare(
          `INSERT INTO user_parents (user_id, parent_id) VALUES ('a', 'a')`,
        )
        .run(),
    ).toThrow(/CHECK/);
  });

  it('efface les liens avec le parent comme avec l’enfant', () => {
    db.exec(`
      INSERT INTO users (id, first_name, last_name, birth_date) VALUES ('k', 'E', 'N', '2015-01-01');
      INSERT INTO user_parents (user_id, parent_id) VALUES ('k', 'a');
    `);
    db.exec(`DELETE FROM users WHERE id = 'a'`);
    expect(db.prepare('SELECT * FROM user_parents').all()).toEqual([]);

    db.exec(`INSERT INTO user_parents (user_id, parent_id) VALUES ('k', 'b')`);
    db.exec(`DELETE FROM users WHERE id = 'k'`);
    expect(db.prepare('SELECT * FROM user_parents').all()).toEqual([]);
  });
});
