import { FakeD1Database } from './fake-bindings';

const INSERT_USER =
  'INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';

describe('FakeD1Database (double unique users + liaisons + référentiel)', () => {
  it('insère un compte avec identité et applique UNIQUE(email)', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_USER)
      .bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
      .run();
    await expect(
      db
        .prepare(INSERT_USER)
        .bind('u2', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
        .run(),
    ).rejects.toThrow(/UNIQUE constraint failed: users.email/);
  });

  it('applique l’unicité de la licence à la mise à jour', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_USER)
      .bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
      .run();
    await db
      .prepare(INSERT_USER)
      .bind('u2', 'b@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
      .run();
    const update =
      "UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, licence_number = ?, category_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?";
    await db.prepare(update).bind('A', 'B', '1990-01-01', 42, null, 'u1').run();
    await expect(
      db.prepare(update).bind('A', 'B', '1990-01-01', 42, null, 'u2').run(),
    ).rejects.toThrow(/UNIQUE constraint failed: users.licence_number/);
  });

  it('supprime en cascade rôles et équipes avec le compte', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_USER)
      .bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
      .run();
    await db
      .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
      .bind('u1', 'coach')
      .run();
    await db
      .prepare('INSERT INTO user_teams (user_id, team_id) VALUES (?, ?)')
      .bind('u1', 't1')
      .run();
    await db.prepare('DELETE FROM users WHERE id = ?').bind('u1').run();
    expect(db.userRoles).toHaveLength(0);
    expect(db.userTeams).toHaveLength(0);
  });

  it('batch exécute les statements dans l’ordre', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_USER)
      .bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
      .run();
    await db.batch([
      db
        .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
        .bind('u1', 'joueur'),
      db.prepare('DELETE FROM user_roles WHERE user_id = ?').bind('u1'),
      db
        .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
        .bind('u1', 'coach'),
    ]);
    const { results } = await db
      .prepare('SELECT role FROM user_roles WHERE user_id = ? ORDER BY role')
      .bind('u1')
      .all<{ role: string }>();
    expect(results).toEqual([{ role: 'coach' }]);
  });
});

describe('FakeD1Database — events', () => {
  const INSERT_EVENT =
    'INSERT INTO events (id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';

  it('insère, lit par id, met à jour et supprime un événement', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_EVENT)
      .bind(
        'e1',
        't1',
        'match',
        null,
        '2026-09-26T13:00',
        '2026-09-26T15:00',
        null,
        null,
        null,
      )
      .run();
    const row = await db
      .prepare('SELECT * FROM events WHERE id = ?')
      .bind('e1')
      .first<{ type: string; created_at: string }>();
    expect(row?.type).toBe('match');
    expect(row?.created_at).toMatch(/Z$/);
    await db
      .prepare(
        "UPDATE events SET team_id = ?, type = ?, title = ?, starts_at = ?, ends_at = ?, meeting_at = ?, location = ?, notes = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
      )
      .bind(
        't1',
        'entrainement',
        'Titre',
        '2026-09-26T13:00',
        '2026-09-26T15:00',
        '2026-09-26T12:00',
        'Nay',
        'notes',
        'e1',
      )
      .run();
    const updated = await db
      .prepare('SELECT * FROM events WHERE id = ?')
      .bind('e1')
      .first<{ type: string; title: string; location: string }>();
    expect(updated).toMatchObject({
      type: 'entrainement',
      title: 'Titre',
      location: 'Nay',
    });
    await db.prepare('DELETE FROM events WHERE id = ?').bind('e1').run();
    expect(
      await db.prepare('SELECT * FROM events WHERE id = ?').bind('e1').first(),
    ).toBeNull();
  });

  it('liste une fenêtre triée par starts_at puis id et compte par équipe', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_EVENT)
      .bind(
        'b',
        't1',
        'match',
        null,
        '2026-09-26T13:00',
        '2026-09-26T15:00',
        null,
        null,
        null,
      )
      .run();
    await db
      .prepare(INSERT_EVENT)
      .bind(
        'a',
        't2',
        'match',
        null,
        '2026-09-26T13:00',
        '2026-09-26T15:00',
        null,
        null,
        null,
      )
      .run();
    await db
      .prepare(INSERT_EVENT)
      .bind(
        'c',
        't1',
        'entrainement',
        null,
        '2026-10-02T18:00',
        '2026-10-02T19:30',
        null,
        null,
        null,
      )
      .run();
    const { results } = await db
      .prepare(
        'SELECT * FROM events WHERE starts_at >= ? AND starts_at <= ? ORDER BY starts_at, id',
      )
      .bind('2026-09-01T00:00', '2026-09-30T23:59')
      .all<{ id: string }>();
    expect(results.map((r) => r.id)).toEqual(['a', 'b']);
    const count = await db
      .prepare('SELECT COUNT(*) AS n FROM events WHERE team_id = ?')
      .bind('t1')
      .first<{ n: number }>();
    expect(count?.n).toBe(2);
  });
});
