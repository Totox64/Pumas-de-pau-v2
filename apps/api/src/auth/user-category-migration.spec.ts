import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0020 on a populated database: it drops
 * `users.category_id`, so every other column of the accounts and every table
 * referencing `users` must come out unchanged.
 */
describe('migration 0020 — SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let tables: string[];
  const before: Record<string, unknown[]> = {};
  const LINKED = [
    'user_roles',
    'user_teams',
    'user_played_teams',
    'user_diplomas',
    'user_parents',
    'password_reset_requests',
    'password_reset_links',
    'push_subscriptions',
    'push_outbox',
    'event_official_responses',
    'event_invitees',
    'match_officials',
  ];
  const USER_COLUMNS =
    'id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number, player_id, created_at, updated_at, session_generation';

  const rows = (table: string) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();
  const accounts = () =>
    db.prepare(`SELECT ${USER_COLUMNS} FROM users ORDER BY id`).all();

  beforeEach(() => {
    db = migratedDatabase('0019_attendance.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes'), ('c2', 'Loisirs');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO players (id, first_name, last_name, birth_date, team_id) VALUES ('p1', 'Léo', 'Bidegain', '2014-03-01', 't1');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number, category_id, player_id, session_generation) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02', 12, 'c1', NULL, 3),
        ('b', 'b@x.fr', 'h', 's', 100, 'Paul', 'Sallaberry', '1990-01-01', NULL, 'c2', NULL, 0),
        ('k', NULL, NULL, NULL, NULL, 'Léo', 'Bidegain', '2014-03-01', 34, NULL, 'p1', 0);
      INSERT INTO user_roles (user_id, role) VALUES ('a', 'bureau-admin'), ('a', 'coach'), ('k', 'joueur');
      INSERT INTO user_teams (user_id, team_id) VALUES ('a', 't1');
      INSERT INTO user_played_teams (user_id, team_id) VALUES ('k', 't1');
      INSERT INTO user_diplomas (user_id, diploma, obtained_at) VALUES ('a', 'AF1', '2024-05-01');
      INSERT INTO user_parents (user_id, parent_id) VALUES ('k', 'a');
      INSERT INTO password_reset_requests (user_id, requested_at) VALUES ('a', '2026-11-14T09:00:00.000Z');
      INSERT INTO password_reset_links (user_id, token_hash, expires_at, created_at) VALUES ('b', 'th', '2026-11-15T09:00:00.000Z', '2026-11-14T09:00:00.000Z');
      INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('e1', 'a', 'p', 'k');
      INSERT INTO push_outbox (endpoint, user_id, payload) VALUES ('e1', 'a', '{}');
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES ('ev1', 't1', 'match', '2026-12-01T10:00', '2026-12-01T12:00');
      INSERT INTO event_official_responses (event_id, user_id, post, response) VALUES ('ev1', 'a', 'arbitre', 'present');
      INSERT INTO event_invitees (event_id, user_id, status) VALUES ('ev1', 'k', 'present');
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
        ).some((fk) => fk.table === 'users'),
      );
    for (const table of [...tables, 'categories', 'teams', 'players', 'events'])
      before[table] = rows(table);
    before['users'] = accounts();

    applyMigration(db, '0020_drop_user_category.sql');
  });

  afterEach(() => {
    db.close();
  });

  it('chaque table liée à users est peuplée', () => {
    expect(tables).toEqual(expect.arrayContaining(LINKED));
    for (const table of tables) expect(before[table]).not.toEqual([]);
  });

  it('supprime users.category_id et sa clé étrangère vers categories', () => {
    const columns = (
      db.prepare('PRAGMA table_info(users)').all() as { name: string }[]
    ).map((column) => column.name);
    expect(columns).not.toContain('category_id');
    expect(columns.join(', ')).toBe(USER_COLUMNS);
    expect(db.prepare('PRAGMA foreign_key_list(users)').all()).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ table: 'categories' }),
      ]),
    );
  });

  it('conserve à l’identique les comptes et chaque table liée', () => {
    expect(accounts()).toEqual(before['users']);
    for (const table of [...tables, 'categories', 'teams', 'players', 'events'])
      expect(rows(table)).toEqual(before[table]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('une catégorie portée seulement par des comptes devient supprimable', () => {
    db.exec(`DELETE FROM categories WHERE id = 'c2'`);
    expect(db.prepare('SELECT id FROM categories').all()).toEqual([
      { id: 'c1' },
    ]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({
      n: 3,
    });
  });
});
