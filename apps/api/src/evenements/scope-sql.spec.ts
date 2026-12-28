import type { DatabaseSync } from 'node:sqlite';
import { adultBirthDateCutoff, addDays } from '@pumas/shared-contracts';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { loadPlayerChildren } from './scope';

/**
 * `loadPlayerChildren` on real SQLite built from the real migrations: access
 * to events now depends on this statement, which the fake D1 only
 * re-implements.
 */
describe('loadPlayerChildren — SQL réel sur les migrations réelles', () => {
  const NOW = new Date('2026-11-21T12:00:00Z');
  let db: DatabaseSync;

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('parent', 'p@x.fr', 'h', 's', 100, 'Pa', 'Rent', '1980-01-01'),
        ('other', 'o@x.fr', 'h', 's', 100, 'Au', 'Tre', '1980-01-01'),
        ('minor', 'm@x.fr', 'h', 's', 100, 'Mi', 'Neur', '2013-05-01'),
        ('noaccess', NULL, NULL, NULL, NULL, 'No', 'Access', '2012-05-01'),
        ('plain', NULL, NULL, NULL, NULL, 'Pl', 'Ain', '2014-05-01'),
        ('adult', 'a@x.fr', 'h', 's', 100, 'Ad', 'Ulte', '2000-01-01'),
        ('foreign', 'f@x.fr', 'h', 's', 100, 'Fo', 'Reign', '2013-05-01');
      INSERT INTO categories (id, name) VALUES ('cat', 'U12');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'cat', 'U12 A'), ('t2', 'cat', 'U12 B');
      INSERT INTO user_roles (user_id, role) VALUES
        ('minor', 'joueur'), ('noaccess', 'joueur'), ('adult', 'joueur'), ('foreign', 'joueur');
      INSERT INTO user_parents (user_id, parent_id) VALUES
        ('minor', 'parent'), ('noaccess', 'parent'), ('plain', 'parent'),
        ('adult', 'parent'), ('foreign', 'other');
      INSERT INTO user_played_teams (user_id, team_id) VALUES
        ('minor', 't1'), ('noaccess', 't1'), ('noaccess', 't2'),
        ('plain', 't1'), ('adult', 't1'), ('foreign', 't1');
    `);
  });

  afterEach(() => {
    db.close();
  });

  it('rend les enfants joueurs au lien effectif, avec ou sans accès, et toutes leurs équipes', async () => {
    const children = await loadPlayerChildren(asD1(db), 'parent', NOW);
    expect(children.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      {
        id: 'minor',
        firstName: 'Mi',
        hasAccess: true,
        playedTeamIds: new Set(['t1']),
      },
      {
        id: 'noaccess',
        firstName: 'No',
        hasAccess: false,
        playedTeamIds: new Set(['t1', 't2']),
      },
    ]);
  });

  it('loadPlayerChildren lit le prénom de l’enfant', async () => {
    db.exec(`UPDATE users SET first_name = 'Léo' WHERE id = 'minor'`);
    const children = await loadPlayerChildren(asD1(db), 'parent', NOW);
    expect(children.find((c) => c.id === 'minor')?.firstName).toBe('Léo');
  });

  it('exclut l’enfant sans le rôle joueur, l’adulte avec accès et l’enfant d’un autre parent', async () => {
    const ids = (await loadPlayerChildren(asD1(db), 'parent', NOW)).map(
      (c) => c.id,
    );
    expect(ids).not.toContain('plain');
    expect(ids).not.toContain('adult');
    expect(ids).not.toContain('foreign');
    expect(await loadPlayerChildren(asD1(db), 'nobody', NOW)).toEqual([]);
  });

  it('un enfant joueur sans équipe est rendu avec un ensemble vide', async () => {
    db.exec(`DELETE FROM user_played_teams WHERE user_id = 'minor'`);
    const children = await loadPlayerChildren(asD1(db), 'parent', NOW);
    expect(children.find((c) => c.id === 'minor')).toEqual({
      id: 'minor',
      firstName: 'Mi',
      hasAccess: true,
      playedTeamIds: new Set(),
    });
  });

  it('rend l’enfant joueur majeur sans accès', async () => {
    db.exec(`
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('grown', NULL, NULL, NULL, NULL, 'Gr', 'Own', '2000-01-01');
      INSERT INTO user_roles (user_id, role) VALUES ('grown', 'joueur');
      INSERT INTO user_parents (user_id, parent_id) VALUES ('grown', 'parent');
    `);
    const children = await loadPlayerChildren(asD1(db), 'parent', NOW);
    expect(children.find((c) => c.id === 'grown')).toEqual({
      id: 'grown',
      firstName: 'Gr',
      hasAccess: false,
      playedTeamIds: new Set(),
    });
  });

  it('exclut l’enfant avec accès le jour de sa majorité, pas la veille', async () => {
    const cutoff = adultBirthDateCutoff(NOW);
    const isListed = async () =>
      (await loadPlayerChildren(asD1(db), 'parent', NOW)).some(
        (c) => c.id === 'minor',
      );
    const setBirthDate = db.prepare(
      `UPDATE users SET birth_date = ? WHERE id = 'minor'`,
    );

    setBirthDate.run(cutoff);
    expect(await isListed()).toBe(false);
    setBirthDate.run(addDays(cutoff, 1));
    expect(await isListed()).toBe(true);
  });
});
