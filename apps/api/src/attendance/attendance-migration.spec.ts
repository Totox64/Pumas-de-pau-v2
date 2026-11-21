import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0019 on a populated database: it rebuilds
 * `user_roles` and extends `events`, so a lost row or a wrong backfill would
 * silently corrupt data (DT-064).
 */
describe('migration 0019 — SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  const rows = (table: string) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();

  beforeEach(() => {
    db = migratedDatabase('0018_user_parents.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number, category_id) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02', 12, 'c1'),
        ('b', 'b@x.fr', 'h', 's', 100, 'Paul', 'Sallaberry', '1990-01-01', NULL, NULL);
      INSERT INTO user_roles (user_id, role) VALUES ('a', 'bureau-admin'), ('a', 'coach'), ('b', 'officiel');
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES
        ('past', 't1', 'match', '2000-01-01T10:00', '2000-01-01T12:00'),
        ('future', 't1', 'match', '2999-01-01T10:00', '2999-01-01T12:00');
    `);
  });

  it('les rôles existants survivent à la reconstruction', () => {
    const before = rows('user_roles');
    applyMigration(db, '0019_attendance.sql');
    expect(rows('user_roles')).toEqual(before);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    const leftovers = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE name LIKE '%\\_new' ESCAPE '\\'`,
      )
      .all();
    expect(leftovers).toEqual([]);
  });

  it('joueur est de nouveau un rôle accepté, un rôle inconnu refusé', () => {
    applyMigration(db, '0019_attendance.sql');
    db.exec(`INSERT INTO user_roles (user_id, role) VALUES ('b', 'joueur')`);
    expect(() =>
      db.exec(`INSERT INTO user_roles (user_id, role) VALUES ('b', 'arbitre')`),
    ).toThrow();
  });

  it('un évènement passé est figé sans invité, un évènement à venir ne l’est pas', () => {
    applyMigration(db, '0019_attendance.sql');
    const frozen = (id: string) =>
      (
        db
          .prepare('SELECT invitees_frozen_at AS f FROM events WHERE id = ?')
          .get(id) as { f: string | null }
      ).f;
    expect(frozen('past')).not.toBeNull();
    expect(frozen('future')).toBeNull();
    expect(rows('event_invitees')).toEqual([]);
  });

  it('chaque évènement reçoit le délai de 7 jours à la même heure', () => {
    applyMigration(db, '0019_attendance.sql');
    expect(
      db
        .prepare(
          `SELECT invite_lead_days, invite_at, invitees_mode, launched_at FROM events WHERE id = 'future'`,
        )
        .get(),
    ).toEqual({
      invite_lead_days: 7,
      invite_at: '2998-12-25T10:00',
      invitees_mode: 'team',
      launched_at: null,
    });
  });

  it('supprimer un évènement ou un compte efface ses états', () => {
    applyMigration(db, '0019_attendance.sql');
    db.exec('PRAGMA foreign_keys = ON');
    const seed = () =>
      db.exec(`
        INSERT OR IGNORE INTO event_invitees (event_id, user_id, status) VALUES ('future', 'b', 'present');
        INSERT OR IGNORE INTO user_played_teams (user_id, team_id) VALUES ('b', 't1');
      `);
    seed();
    db.exec(`DELETE FROM events WHERE id = 'future'`);
    expect(rows('event_invitees')).toEqual([]);
    db.exec(
      `INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES ('f2', 't1', 'match', '2999-02-01T10:00', '2999-02-01T12:00')`,
    );
    db.exec(
      `INSERT INTO event_invitees (event_id, user_id, status) VALUES ('f2', 'b', 'absent')`,
    );
    db.exec(`DELETE FROM users WHERE id = 'b'`);
    expect(rows('event_invitees')).toEqual([]);
    expect(rows('user_played_teams')).toEqual([]);
  });

  it('un délai hors de 0 à 30 est refusé', () => {
    applyMigration(db, '0019_attendance.sql');
    expect(() =>
      db.exec(`UPDATE events SET invite_lead_days = 31 WHERE id = 'future'`),
    ).toThrow();
  });
});
