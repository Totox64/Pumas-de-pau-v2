import type { DatabaseSync } from 'node:sqlite';
import { migratedDatabase } from '../testing/sqlite-d1';

/** Real SQL of migration 0024 (DF-025, DT-072), foreign keys enforced. */
describe('migration 0024 — tables des statistiques des joueurs', () => {
  let db: DatabaseSync;
  const count = (table: string, where = '1=1') =>
    (
      db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get() as {
        n: number;
      }
    ).n;
  const tables = [
    'followed_championships',
    'site_player_matches',
    'match_rejections',
    'match_spellings',
    'stats_snapshots',
  ];

  beforeEach(() => {
    db = migratedDatabase('0024_player_stats.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('cat', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'cat', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('u1', 'u1@x.fr', 'h', 's', 100, 'Aaa', 'Bbb', '2014-01-01'),
        ('u2', 'u2@x.fr', 'h', 's', 100, 'Ccc', 'Ddd', '2014-01-01');
      INSERT INTO followed_championships (id, team_id, event_slug, wbsc_team_id, name, team_name, season, created_at)
        VALUES ('c1', 't1', 'slug', '42023', 'R1', 'Pumas', '2026', '2026-12-11T10:00');
      INSERT INTO site_player_matches (championship_id, site_row_id, user_id, origin, site_first_name, site_last_name)
        VALUES ('c1', '693485', 'u1', 'auto', 'Aaa', 'Bbb');
      INSERT INTO match_rejections (championship_id, site_row_id, user_id) VALUES ('c1', '111', 'u1');
      INSERT INTO match_spellings (team_id, name_key, birth_year, user_id) VALUES ('t1', 'aaa bbb', 0, 'u1');
      INSERT INTO stats_snapshots (key, championship_id, user_id, payload, fetched_at) VALUES
        ('k-c1', 'c1', NULL, '{}', '2026-12-11T10:00'),
        ('k-u1', NULL, 'u1', NULL, '2026-12-11T10:00');
    `);
  });

  it('supprimer une équipe emporte ses championnats suivis, liens, refus, écritures et copies', () => {
    db.exec(`DELETE FROM teams WHERE id = 't1'`);
    for (const t of tables.slice(0, 4)) expect(count(t)).toBe(0);
    expect(count('stats_snapshots', `key = 'k-c1'`)).toBe(0);
    // A copy owned by an account only follows the account.
    expect(count('stats_snapshots', `key = 'k-u1'`)).toBe(1);
  });

  it('supprimer un compte efface ses liens, refus, écritures et copies', () => {
    db.exec(`DELETE FROM users WHERE id = 'u1'`);
    for (const t of tables.slice(1)) expect(count(t, `user_id = 'u1'`)).toBe(0);
    expect(count('stats_snapshots', `key = 'k-c1'`)).toBe(1);
    expect(count('followed_championships')).toBe(1);
  });

  it('un compte n’a qu’une ligne par championnat, une ligne qu’un compte', () => {
    expect(() =>
      db.exec(
        `INSERT INTO site_player_matches (championship_id, site_row_id, user_id, origin, site_first_name, site_last_name) VALUES ('c1','999','u1','auto','A','B')`,
      ),
    ).toThrow(/UNIQUE/);
    expect(() =>
      db.exec(
        `INSERT INTO site_player_matches (championship_id, site_row_id, user_id, origin, site_first_name, site_last_name) VALUES ('c1','693485','u2','auto','A','B')`,
      ),
    ).toThrow(/UNIQUE|PRIMARY/);
  });

  it('l’origine d’un lien est auto ou manual', () => {
    expect(() =>
      db.exec(
        `INSERT INTO site_player_matches (championship_id, site_row_id, user_id, origin, site_first_name, site_last_name) VALUES ('c1','999','u2','other','A','B')`,
      ),
    ).toThrow(/CHECK/);
  });

  it('le même championnat ne se suit pas deux fois pour une équipe', () => {
    expect(() =>
      db.exec(
        `INSERT INTO followed_championships (id, team_id, event_slug, wbsc_team_id, name, team_name, season, created_at) VALUES ('c2','t1','slug','42023','R1','Pumas','2026','2026-12-11T10:00')`,
      ),
    ).toThrow(/UNIQUE/);
  });
});
