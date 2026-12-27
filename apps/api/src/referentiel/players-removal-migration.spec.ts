import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0021 on a populated database: it drops a column of
 * `users`, a table referenced by many others, so a cascade or SET NULL fired
 * by mistake would silently delete data (DF-022, DT-064).
 */
describe('migration 0021 — SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let tables: string[];
  const before: Record<string, unknown[]> = {};
  let usersBefore: Record<string, unknown>[];

  const expectedTables = [
    'user_roles',
    'user_teams',
    'user_played_teams',
    'user_diplomas',
    'user_parents',
    'event_invitees',
    'password_reset_requests',
    'password_reset_links',
    'push_subscriptions',
    'push_outbox',
    'event_official_responses',
    'match_officials',
  ];

  const rows = (table: string) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();
  const usersWithoutPlayerId = () =>
    (
      db.prepare('SELECT * FROM users ORDER BY id').all() as Record<
        string,
        unknown
      >[]
    ).map((row) => {
      const rest = { ...row };
      delete rest['player_id'];
      return rest;
    });

  beforeEach(() => {
    db = migratedDatabase('0020_drop_user_category.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U'), ('t2', 'c1', '15U');
      INSERT INTO players (id, first_name, last_name, birth_date, team_id) VALUES ('p1', 'Lucas', 'Etchegaray', '2014-05-05', 't1');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number, player_id) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02', 12, NULL),
        ('k', NULL, NULL, NULL, NULL, 'Enzo', 'Sallaberry', '2015-01-01', NULL, NULL),
        ('j', 'j@x.fr', 'h', 's', 100, 'Lucas', 'Etchegaray', '2014-05-05', NULL, 'p1');
      INSERT INTO user_roles (user_id, role) VALUES ('a', 'bureau-admin'), ('j', 'joueur');
      INSERT INTO user_teams (user_id, team_id) VALUES ('a', 't1');
      INSERT INTO user_played_teams (user_id, team_id) VALUES ('j', 't1');
      INSERT INTO user_diplomas (user_id, diploma) VALUES ('a', 'AF1');
      INSERT INTO user_parents (user_id, parent_id) VALUES ('k', 'a');
      INSERT INTO password_reset_requests (user_id, requested_at) VALUES ('a', '2026-11-14T09:00:00.000Z');
      INSERT INTO password_reset_links (user_id, token_hash, expires_at, created_at) VALUES ('j', 'th', '2026-11-15T09:00:00.000Z', '2026-11-14T09:00:00.000Z');
      INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('e1', 'a', 'p', 'k');
      INSERT INTO push_outbox (endpoint, user_id, payload) VALUES ('e1', 'a', '{}');
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES ('ev1', 't1', 'match', '2026-12-01T10:00', '2026-12-01T12:00');
      INSERT INTO event_official_responses (event_id, user_id, post, response) VALUES ('ev1', 'a', 'arbitre', 'present');
      INSERT INTO match_officials (event_id, validated_by, validated_at) VALUES ('ev1', 'a', '2026-11-01T00:00:00.000Z');
      INSERT INTO event_invitees (event_id, user_id, status, set_by_coach) VALUES ('ev1', 'a', 'present', 1);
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
        ).some((fk) => fk.table === 'users'),
      );
    expect([...tables].sort()).toEqual([...expectedTables].sort());
    for (const table of tables) {
      expect(rows(table).length).toBeGreaterThan(0);
      before[table] = rows(table);
    }
    usersBefore = usersWithoutPlayerId();

    applyMigration(db, '0021_remove_players.sql');
  });

  afterEach(() => {
    db.close();
  });

  it('conserve à l’identique chaque table liée à users et chaque compte', () => {
    for (const table of tables) expect(rows(table)).toEqual(before[table]);
    expect(usersWithoutPlayerId()).toEqual(usersBefore);
    expect(usersBefore).toHaveLength(3);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('supprime players, son index, player_id et sa clé étrangère', () => {
    const columns = (
      db.prepare('PRAGMA table_info(users)').all() as { name: string }[]
    ).map((column) => column.name);
    expect(columns).not.toContain('player_id');
    const names = (
      db.prepare(`SELECT name FROM sqlite_master`).all() as { name: string }[]
    ).map((row) => row.name);
    expect(names).not.toContain('players');
    expect(names).not.toContain('idx_players_team');
    const foreignKeys = db.prepare('PRAGMA foreign_key_list(users)').all() as {
      table: string;
    }[];
    expect(foreignKeys.map((fk) => fk.table)).not.toContain('players');
    expect(names).toContain('idx_users_email');
    expect(names).toContain('idx_users_licence');
    const licenceIndex = db
      .prepare(`SELECT sql FROM sqlite_master WHERE name = 'idx_users_licence'`)
      .get() as { sql: string };
    expect(licenceIndex.sql).toContain('WHERE licence_number IS NOT NULL');
  });

  it('garde les contraintes de users', () => {
    const insert = (sql: string) => () => db.exec(sql);
    expect(
      insert(
        `INSERT INTO users (id, email, first_name, last_name, birth_date) VALUES ('x', 'x@x.fr', 'E', 'N', '2015-01-01')`,
      ),
    ).toThrow(/CHECK constraint failed/);
    expect(
      insert(
        `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES ('z', 'a@x.fr', 'h', 's', 1, 'E', 'N', '1980-01-01')`,
      ),
    ).toThrow(/UNIQUE constraint failed: users.email/);
    expect(
      insert(
        `INSERT INTO users (id, first_name, last_name, birth_date, licence_number) VALUES ('l', 'E', 'N', '1980-01-01', 12)`,
      ),
    ).toThrow(/UNIQUE/);
    db.exec(`
      INSERT INTO users (id, first_name, last_name, birth_date) VALUES ('n1', 'E', 'N', '2015-01-01');
      INSERT INTO users (id, first_name, last_name, birth_date) VALUES ('n2', 'E', 'N', '2015-01-01');
    `);
  });

  it('garde les cascades vers les tables liées', () => {
    const linked = {
      user_roles: 'user_id',
      user_parents: 'parent_id',
      event_invitees: 'user_id',
    };
    for (const [table, column] of Object.entries(linked)) {
      expect(
        db.prepare(`SELECT * FROM ${table} WHERE ${column} = 'a'`).all(),
      ).not.toEqual([]);
    }
    db.exec(`DELETE FROM users WHERE id = 'a'`);
    for (const [table, column] of Object.entries(linked)) {
      expect(
        db.prepare(`SELECT * FROM ${table} WHERE ${column} = 'a'`).all(),
      ).toEqual([]);
    }
    expect(
      db.prepare(`SELECT validated_by FROM match_officials`).all(),
    ).toEqual([{ validated_by: null }]);
  });
});
