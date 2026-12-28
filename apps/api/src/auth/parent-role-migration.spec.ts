import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0028 on a populated database: it rebuilds
 * `user_roles` and `event_roles` to accept `parent`, then gives the role to
 * the accounts already linked to a child.
 */
describe('migration 0028 — SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let rolesBefore: Record<string, unknown>[];
  let eventRolesBefore: unknown[];

  const userRoles = () =>
    db
      .prepare('SELECT user_id, role FROM user_roles ORDER BY user_id, role')
      .all() as Record<string, unknown>[];
  const eventRoles = () =>
    db.prepare('SELECT event_id, role FROM event_roles ORDER BY 1, 2').all();
  const rolesOf = (userId: string) =>
    userRoles()
      .filter((row) => row['user_id'] === userId)
      .map((row) => row['role']);
  const inviteRole = (role: string) =>
    db
      .prepare('INSERT INTO event_roles (event_id, role) VALUES (?, ?)')
      .run('ev1', role);

  beforeEach(() => {
    db = migratedDatabase('0027_other_events.sql');
    const user = db.prepare(
      `INSERT INTO users (id, first_name, last_name, birth_date) VALUES (?, 'F', 'L', ?)`,
    );
    for (const id of ['mother', 'coach', 'alone']) user.run(id, '1987-07-02');
    for (const id of ['kid1', 'kid2']) user.run(id, '2014-03-01');
    db.exec(`
      INSERT INTO user_parents (user_id, parent_id) VALUES
        ('kid1', 'mother'), ('kid2', 'mother'), ('kid1', 'coach');
      INSERT INTO user_roles (user_id, role) VALUES
        ('coach', 'coach'), ('kid1', 'joueur'), ('alone', 'bureau-admin');
      INSERT INTO events (id, team_id, type, title, starts_at, ends_at) VALUES
        ('ev1', NULL, 'autre', 'AG', '2027-01-30T10:00', '2027-01-30T12:00');
      INSERT INTO event_roles (event_id, role) VALUES ('ev1', 'coach'), ('ev1', 'officiel');
    `);
    rolesBefore = userRoles();
    eventRolesBefore = eventRoles();

    applyMigration(db, '0028_parent_role.sql');
  });

  afterEach(() => {
    db.close();
  });

  it('garde les rôles existants des comptes et des évènements', () => {
    expect(rolesBefore).not.toEqual([]);
    expect(userRoles().filter((row) => row['role'] !== 'parent')).toEqual(
      rolesBefore,
    );
    expect(eventRolesBefore).not.toEqual([]);
    expect(eventRoles()).toEqual(eventRolesBefore);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('donne « parent » une seule fois aux comptes reliés à un enfant, et à eux seuls', () => {
    expect(rolesOf('mother')).toEqual(['parent']);
    expect(rolesOf('coach')).toEqual(['coach', 'parent']);
    expect(rolesOf('alone')).toEqual(['bureau-admin']);
    expect(rolesOf('kid1')).toEqual(['joueur']);
    expect(rolesOf('kid2')).toEqual([]);
  });

  it('event_roles accepte « parent » et refuse « joueur »', () => {
    expect(() => inviteRole('parent')).not.toThrow();
    expect(() => inviteRole('joueur')).toThrow(/CHECK/);
  });

  it('les index des deux tables sont recréés', () => {
    const indexes = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
      .all()
      .map((row) => (row as { name: string }).name);
    expect(indexes).toEqual(
      expect.arrayContaining(['idx_user_roles_role', 'idx_event_roles_role']),
    );
  });
});
