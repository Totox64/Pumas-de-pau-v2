import { OfficialResponseRepository } from '../evenements/official-responses';
import { FakeD1Database, FakeR2Bucket } from './fake-bindings';
import { UPDATE_EVENT } from '../evenements/events';

describe('FakeR2Bucket — écriture', () => {
  it('relit un put binaire par arrayBuffer et garde les semis texte', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('a/b.bin', new Uint8Array([1, 2, 3]));
    bucket.put('a/t.txt', 'hé');
    const bin = await bucket.get('a/b.bin');
    expect(
      new Uint8Array((await bin?.arrayBuffer()) ?? new ArrayBuffer(0)),
    ).toEqual(new Uint8Array([1, 2, 3]));
    expect(bin?.size).toBe(3);
    expect((await bucket.get('a/t.txt'))?.size).toBe(3);
  });

  it('refuse un flux de longueur inconnue, accepte le corps d’un objet R2, comme R2', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('a', new Uint8Array([1, 2, 3]));
    const unknown = new Response(new Uint8Array([9])).body as ReadableStream;
    await expect(bucket.put('b', unknown)).rejects.toThrow();
    const object = await bucket.get('a');
    await bucket.put('c', object?.body as ReadableStream);
    expect((await bucket.get('c'))?.size).toBe(3);
  });

  it('supprime et liste les clés triées', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('b', 'x');
    bucket.put('a', 'x');
    expect(bucket.keys()).toEqual(['a', 'b']);
    await bucket.delete('a');
    expect(bucket.keys()).toEqual(['b']);
  });

  it('delete accepte une liste de clés', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('a', 'x');
    bucket.put('b', 'x');
    bucket.put('c', 'x');
    await bucket.delete(['a', 'b']);
    expect(bucket.keys()).toEqual(['c']);
  });

  it('failingPut et failingDelete jettent sans écrire', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('k', 'x');
    bucket.failingPut = true;
    await expect(bucket.put('n', 'y')).rejects.toThrow();
    expect(bucket.keys()).toEqual(['k']);
    bucket.failingPut = false;
    bucket.failingDelete = true;
    await expect(bucket.delete('k')).rejects.toThrow();
    expect(bucket.keys()).toEqual(['k']);
  });
});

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
      "UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, licence_number = ?, session_generation = session_generation + ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?";
    await db.prepare(update).bind('A', 'B', '1990-01-01', 42, 0, 'u1').run();
    await expect(
      db.prepare(update).bind('A', 'B', '1990-01-01', 42, 0, 'u2').run(),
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
        .bind('u1', 'officiel'),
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
    'INSERT INTO events (id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes, is_private, invite_lead_days, invite_at, invitees_mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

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
        0,
        7,
        '2026-09-19T13:00',
        'team',
      )
      .run();
    const row = await db
      .prepare('SELECT * FROM events WHERE id = ?')
      .bind('e1')
      .first<{ type: string; created_at: string }>();
    expect(row?.type).toBe('match');
    expect(row?.created_at).toMatch(/Z$/);
    await db
      .prepare(UPDATE_EVENT)
      .bind(
        't1',
        'entrainement',
        'Titre',
        '2026-09-26T13:00',
        '2026-09-26T15:00',
        '2026-09-26T12:00',
        'Nay',
        'notes',
        1,
        null,
        3,
        '2026-09-23T13:00',
        null,
        null,
        null,
        null,
        'team',
        0,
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
      invite_lead_days: 3,
      invite_at: '2026-09-23T13:00',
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
        0,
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
        0,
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
        0,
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

describe('FakeD1Database — officiels', () => {
  const INSERT_EVENT =
    'INSERT INTO events (id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes, is_private) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
  const UPSERT_MATCH =
    'INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level) VALUES (?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET arbitres_count = excluded.arbitres_count, arbitres_min_level = excluded.arbitres_min_level, scoreurs_count = excluded.scoreurs_count, scoreurs_min_level = excluded.scoreurs_min_level';
  const UPSERT_RESPONSE =
    "INSERT INTO event_official_responses (event_id, user_id, post, response) VALUES (?, ?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET post = excluded.post, response = excluded.response, retained = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

  const INSERT_DIPLOMA =
    'INSERT INTO user_diplomas (user_id, diploma, obtained_at) VALUES (?, ?, ?)';

  it('diplômes : remplace et lit par compte avec la date d’obtention, cascade à la suppression du compte', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_USER)
      .bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
      .run();
    await db.prepare(INSERT_DIPLOMA).bind('u1', 'SF1', null).run();
    await db.prepare(INSERT_DIPLOMA).bind('u1', 'AF1', '2023-03-14').run();
    const { results } = await db
      .prepare(
        'SELECT diploma, obtained_at FROM user_diplomas WHERE user_id = ? ORDER BY diploma',
      )
      .bind('u1')
      .all<{ diploma: string; obtained_at: string | null }>();
    expect(results).toEqual([
      { diploma: 'AF1', obtained_at: '2023-03-14' },
      { diploma: 'SF1', obtained_at: null },
    ]);
    const { results: all } = await db
      .prepare(
        'SELECT user_id, diploma, obtained_at FROM user_diplomas ORDER BY diploma',
      )
      .all();
    expect(all).toEqual([
      { user_id: 'u1', diploma: 'AF1', obtained_at: '2023-03-14' },
      { user_id: 'u1', diploma: 'SF1', obtained_at: null },
    ]);
    await db
      .prepare('DELETE FROM user_diplomas WHERE user_id = ?')
      .bind('u1')
      .run();
    expect(db.userDiplomas).toHaveLength(0);
    await db.prepare(INSERT_DIPLOMA).bind('u1', 'AF1', null).run();
    await db.prepare('DELETE FROM users WHERE id = ?').bind('u1').run();
    expect(db.userDiplomas).toHaveLength(0);
  });

  it('table diplomas : amorcée avec les durées par défaut, lue par code, durée modifiable', async () => {
    const db = new FakeD1Database();
    const read = async () =>
      (
        await db
          .prepare('SELECT code, validity_years FROM diplomas ORDER BY code')
          .all<{ code: string; validity_years: number | null }>()
      ).results;
    const rows = await read();
    expect(rows).toHaveLength(14);
    expect(rows.map((r) => r.code)).toEqual(
      [...rows.map((r) => r.code)].sort(),
    );
    expect(rows).toContainEqual({ code: 'AJ', validity_years: 4 });
    expect(rows).toContainEqual({ code: 'AF1', validity_years: null });
    await db
      .prepare('UPDATE diplomas SET validity_years = ? WHERE code = ?')
      .bind(5, 'AF1')
      .run();
    await db
      .prepare('UPDATE diplomas SET validity_years = ? WHERE code = ?')
      .bind(null, 'AJ')
      .run();
    expect(await read()).toEqual(
      expect.arrayContaining([
        { code: 'AF1', validity_years: 5 },
        { code: 'AJ', validity_years: null },
      ]),
    );
  });

  it('défaut d’équipe : upsert, lecture, suppression, cascade à la suppression de l’équipe', async () => {
    const db = new FakeD1Database();
    await db
      .prepare('INSERT INTO teams (id, category_id, name) VALUES (?, ?, ?)')
      .bind('t1', 'c1', 'U13')
      .run();
    const upsert =
      'INSERT INTO team_official_defaults (team_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level) VALUES (?, ?, ?, ?, ?) ON CONFLICT(team_id) DO UPDATE SET arbitres_count = excluded.arbitres_count, arbitres_min_level = excluded.arbitres_min_level, scoreurs_count = excluded.scoreurs_count, scoreurs_min_level = excluded.scoreurs_min_level';
    await db.prepare(upsert).bind('t1', 2, 1, 0, null).run();
    await db.prepare(upsert).bind('t1', 2, 1, 1, 2).run();
    expect(db.teamOfficialDefaults).toHaveLength(1);
    expect(
      await db
        .prepare('SELECT * FROM team_official_defaults WHERE team_id = ?')
        .bind('t1')
        .first(),
    ).toMatchObject({ scoreurs_count: 1, scoreurs_min_level: 2 });
    await db.prepare('DELETE FROM teams WHERE id = ?').bind('t1').run();
    expect(db.teamOfficialDefaults).toHaveLength(0);
  });

  it('match_officials : upsert conserve locked_at, verrou / déverrouillage, cascade à la suppression de l’événement', async () => {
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
        0,
      )
      .run();
    await db.prepare(UPSERT_MATCH).bind('e1', 2, 1, 1, 1).run();
    await db
      .prepare(
        "UPDATE match_officials SET locked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE event_id = ?",
      )
      .bind('e1')
      .run();
    await db.prepare(UPSERT_MATCH).bind('e1', 3, 2, 1, 1).run();
    const row = await db
      .prepare('SELECT * FROM match_officials WHERE event_id = ?')
      .bind('e1')
      .first<{ arbitres_count: number; locked_at: string | null }>();
    expect(row?.arbitres_count).toBe(3);
    expect(row?.locked_at).toMatch(/Z$/);
    await db
      .prepare('UPDATE match_officials SET locked_at = NULL WHERE event_id = ?')
      .bind('e1')
      .run();
    expect(db.matchOfficials[0].locked_at).toBeNull();
    await db.prepare('DELETE FROM events WHERE id = ?').bind('e1').run();
    expect(db.matchOfficials).toHaveLength(0);
  });

  it('réponses : un batch de verrouillage refuse un absent ou un présent sur un autre poste, comme les contraintes D1', async () => {
    const db = new FakeD1Database();
    const repo = new OfficialResponseRepository(db as unknown as D1Database);
    await repo.upsert('e1', 'u1', { response: 'absent' });
    await repo.upsert('e1', 'u2', { response: 'present', post: 'scoreur' });
    await expect(
      repo.lock('e1', { arbitre: ['u1'], scoreur: [] }),
    ).rejects.toThrow(/CHECK constraint failed/);
    await expect(
      repo.lock('e1', { arbitre: ['u2'], scoreur: [] }),
    ).rejects.toThrow(/NOT NULL constraint failed/);
  });

  it.each([
    ['un absent retenu', 'u1', /CHECK constraint failed/],
    ['un présent sur l’autre poste', 'u2', /NOT NULL constraint failed/],
  ])(
    'réponses : %s refusé au verrouillage ne laisse rien d’écrit, comme le rollback D1',
    async (_, userId, error) => {
      const db = new FakeD1Database();
      const repo = new OfficialResponseRepository(db as unknown as D1Database);
      await db.prepare(UPSERT_MATCH).bind('e1', 2, 1, 1, 1).run();
      await repo.upsert('e1', 'u1', { response: 'absent' });
      await repo.upsert('e1', 'u2', { response: 'present', post: 'scoreur' });
      const responses = structuredClone(db.officialResponses);
      const matches = structuredClone(db.matchOfficials);
      await expect(
        repo.lock('e1', { arbitre: ['u3', userId], scoreur: [] }),
      ).rejects.toThrow(error);
      expect(db.officialResponses).toEqual(responses);
      expect(db.matchOfficials).toEqual(matches);
      await expect(db.batch([])).resolves.toEqual([]);
    },
  );

  it('réponses : upsert remet retained à 0, retenus par compte, remise à zéro, cascade événement et compte', async () => {
    const db = new FakeD1Database();
    await db
      .prepare(INSERT_USER)
      .bind('u1', 'a@x.fr', 'h', 's', 1, 'A', 'B', '1990-01-01')
      .run();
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
        0,
      )
      .run();
    await db
      .prepare(UPSERT_RESPONSE)
      .bind('e1', 'u1', 'arbitre', 'present')
      .run();
    await db
      .prepare(
        "INSERT INTO event_official_responses (event_id, user_id, post, response, retained) VALUES (?, ?, ?, 'present', 1) ON CONFLICT(event_id, user_id) DO UPDATE SET retained = 1",
      )
      .bind('e1', 'u1', 'arbitre')
      .run();
    expect(db.officialResponses[0]).toMatchObject({
      post: 'arbitre',
      response: 'present',
      retained: 1,
    });
    await db.prepare(UPSERT_RESPONSE).bind('e1', 'u1', null, 'absent').run();
    expect(db.officialResponses).toHaveLength(1);
    expect(db.officialResponses[0]).toMatchObject({
      post: null,
      response: 'absent',
      retained: 0,
    });
    await db
      .prepare(
        "INSERT INTO event_official_responses (event_id, user_id, post, response, retained) VALUES (?, ?, ?, 'present', 1) ON CONFLICT(event_id, user_id) DO UPDATE SET retained = 1",
      )
      .bind('e1', 'u1', 'arbitre')
      .run();
    await db
      .prepare(
        'UPDATE event_official_responses SET retained = 0 WHERE event_id = ?',
      )
      .bind('e1')
      .run();
    expect(db.officialResponses[0].retained).toBe(0);
    const { results } = await db
      .prepare('SELECT * FROM event_official_responses WHERE event_id = ?')
      .bind('e1')
      .all();
    expect(results).toHaveLength(1);
    await db.prepare('DELETE FROM events WHERE id = ?').bind('e1').run();
    expect(db.officialResponses).toHaveLength(0);
    await db
      .prepare(INSERT_EVENT)
      .bind(
        'e2',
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
      .prepare(UPSERT_RESPONSE)
      .bind('e2', 'u1', 'arbitre', 'present')
      .run();
    await db.prepare('DELETE FROM users WHERE id = ?').bind('u1').run();
    expect(db.officialResponses).toHaveLength(0);
  });
});
