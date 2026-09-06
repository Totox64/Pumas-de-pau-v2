import { FakeD1Database } from './fake-bindings';

const INSERT_USER =
  'INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';

describe('FakeD1Database (double unique users + liaisons + référentiel)', () => {
  it('insère un compte avec identité et applique UNIQUE(email)', async () => {
    const db = new FakeD1Database();
    await db.prepare(INSERT_USER).bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01').run();
    await expect(
      db.prepare(INSERT_USER).bind('u2', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01').run()
    ).rejects.toThrow(/UNIQUE constraint failed: users.email/);
  });

  it('applique l’unicité de la licence à la mise à jour', async () => {
    const db = new FakeD1Database();
    await db.prepare(INSERT_USER).bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01').run();
    await db.prepare(INSERT_USER).bind('u2', 'b@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01').run();
    const update =
      "UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, licence_number = ?, category_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?";
    await db.prepare(update).bind('A', 'B', '1990-01-01', 42, null, 'u1').run();
    await expect(
      db.prepare(update).bind('A', 'B', '1990-01-01', 42, null, 'u2').run()
    ).rejects.toThrow(/UNIQUE constraint failed: users.licence_number/);
  });

  it('supprime en cascade rôles et équipes avec le compte', async () => {
    const db = new FakeD1Database();
    await db.prepare(INSERT_USER).bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01').run();
    await db.prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)').bind('u1', 'coach').run();
    await db.prepare('INSERT INTO user_teams (user_id, team_id) VALUES (?, ?)').bind('u1', 't1').run();
    await db.prepare('DELETE FROM users WHERE id = ?').bind('u1').run();
    expect(db.userRoles).toHaveLength(0);
    expect(db.userTeams).toHaveLength(0);
  });

  it('batch exécute les statements dans l’ordre', async () => {
    const db = new FakeD1Database();
    await db.prepare(INSERT_USER).bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01').run();
    await db.batch([
      db.prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)').bind('u1', 'joueur'),
      db.prepare('DELETE FROM user_roles WHERE user_id = ?').bind('u1'),
      db.prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)').bind('u1', 'coach'),
    ]);
    const { results } = await db
      .prepare('SELECT role FROM user_roles WHERE user_id = ? ORDER BY role')
      .bind('u1')
      .all<{ role: string }>();
    expect(results).toEqual([{ role: 'coach' }]);
  });
});
