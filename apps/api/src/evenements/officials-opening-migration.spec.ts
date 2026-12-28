import type { DatabaseSync } from 'node:sqlite';
import { applyMigration, migratedDatabase } from '../testing/sqlite-d1';

/**
 * Runs the real migration 0029 on a populated database: every match already
 * validated is considered open, a pending one gets the default lead time.
 */
describe('migration 0029 — SQL réel sur une base peuplée', () => {
  let db: DatabaseSync;
  let responses: unknown[];

  const officialsOf = (id: string) =>
    db
      .prepare(
        'SELECT open_lead_days, opened_at FROM match_officials WHERE event_id = ?',
      )
      .get(id) as { open_lead_days: number; opened_at: string | null };
  const allResponses = () =>
    db
      .prepare('SELECT * FROM event_official_responses ORDER BY 1, 2')
      .all() as unknown[];
  const setLeadDays = (days: number) =>
    db
      .prepare(
        `UPDATE match_officials SET open_lead_days = ? WHERE event_id = 'pending'`,
      )
      .run(days);

  beforeEach(() => {
    db = migratedDatabase('0028_parent_role.sql');
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Sophie', 'Bidegain', '1987-07-02');
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES
        ('validated', 't1', 'match', '2027-05-02T10:00', '2027-05-02T12:00'),
        ('locked', 't1', 'match', '2027-05-03T10:00', '2027-05-03T12:00'),
        ('empty', 't1', 'match', '2027-05-04T10:00', '2027-05-04T12:00'),
        ('pending', 't1', 'match', '2027-05-05T10:00', '2027-05-05T12:00');
      INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, locked_at, validated_at) VALUES
        ('validated', 2, 1, NULL, '2026-11-01T08:00:00.000Z'),
        ('locked', 1, 1, '2026-11-03T08:00:00.000Z', '2026-11-02T08:00:00.000Z'),
        ('empty', 0, NULL, NULL, '2026-11-04T08:00:00.000Z'),
        ('pending', 1, 1, NULL, NULL);
      INSERT INTO event_official_responses (event_id, user_id, post, response, retained) VALUES
        ('validated', 'a', 'arbitre', 'present', 0),
        ('locked', 'a', 'arbitre', 'present', 1);
    `);
    responses = allResponses();
    applyMigration(db, '0029_officials_opening.sql');
  });

  afterEach(() => {
    db.close();
  });

  it.each([
    ['validated', '2026-11-01T08:00:00.000Z'],
    ['locked', '2026-11-02T08:00:00.000Z'],
    ['empty', '2026-11-04T08:00:00.000Z'],
  ])(
    'besoin déjà validé (%s) : ouvert à la date de validation',
    (id, openedAt) => {
      expect(officialsOf(id).opened_at).toBe(openedAt);
    },
  );

  it('besoin à valider : non ouvert, délai de 15 jours', () => {
    expect(officialsOf('pending')).toEqual({
      open_lead_days: 15,
      opened_at: null,
    });
  });

  it('les réponses des officiels sont intactes', () => {
    expect(responses).toHaveLength(2);
    expect(allResponses()).toEqual(responses);
  });

  it('l’index ne garde que les matchs qui peuvent encore s’ouvrir', () => {
    db.exec(`
      INSERT INTO events (id, team_id, type, starts_at, ends_at) VALUES
        ('new-empty', 't1', 'match', '2027-05-06T10:00', '2027-05-06T12:00'),
        ('new-locked', 't1', 'match', '2027-05-07T10:00', '2027-05-07T12:00'),
        ('new-due', 't1', 'match', '2027-05-08T10:00', '2027-05-08T12:00'),
        ('new-scorers', 't1', 'match', '2027-05-09T10:00', '2027-05-09T12:00');
      INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level, locked_at, validated_at) VALUES
        ('new-empty', 0, NULL, 0, NULL, NULL, '2026-12-01T08:00:00.000Z'),
        ('new-locked', 1, 1, 0, NULL, '2026-12-02T08:00:00.000Z', '2026-12-01T08:00:00.000Z'),
        ('new-due', 1, 1, 0, NULL, NULL, '2026-12-01T08:00:00.000Z'),
        ('new-scorers', 0, NULL, 1, 1, NULL, '2026-12-01T08:00:00.000Z');
    `);
    const indexed = () =>
      db
        .prepare(
          `SELECT sum(ncell) AS n FROM dbstat WHERE name = 'idx_match_officials_unopened'`,
        )
        .get()?.['n'];
    expect(indexed()).toBe(2);
    db.exec(
      `UPDATE match_officials SET locked_at = NULL WHERE event_id = 'new-locked'`,
    );
    expect(indexed()).toBe(3);
  });

  it('délai borné à 0 (tout de suite) – 365', () => {
    expect(() => setLeadDays(0)).not.toThrow();
    expect(() => setLeadDays(365)).not.toThrow();
    expect(() => setLeadDays(366)).toThrow(/CHECK/);
    expect(() => setLeadDays(-1)).toThrow(/CHECK/);
  });
});
