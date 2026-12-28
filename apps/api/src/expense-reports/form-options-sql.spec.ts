import type { DatabaseSync } from 'node:sqlite';
import { addDays, adultBirthDateCutoff } from '@pumas/shared-contracts';
import { EFFECTIVE_CHILD_SQL } from '../family/family-rules';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { listPayees } from './form-options';

/** The « parents » group of `listPayees` on real SQLite and real migrations. */
describe('listPayees — parents au lien effectif, sur SQL réel', () => {
  const NOW = new Date('2026-11-21T12:00:00Z');
  const CUTOFF = adultBirthDateCutoff(NOW);
  let db: DatabaseSync;

  const parentIds = async () =>
    (await listPayees(asD1(db), { userId: 'coach', bureau: false }, 't1', NOW))
      .filter((p) => p.group === 'parents')
      .map((p) => p.userId);

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('coach', 'c@x.fr', 'h', 's', 100, 'Co', 'Ach', '1980-01-01'),
        ('parent', 'p@x.fr', 'h', 's', 100, 'Pa', 'Rent', '1980-01-01'),
        ('child', 'm@x.fr', 'h', 's', 100, 'Ch', 'Ild', '2013-05-01');
      INSERT INTO categories (id, name) VALUES ('cat', 'U18');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'cat', 'U18 A');
      INSERT INTO user_roles (user_id, role) VALUES ('coach', 'coach'), ('child', 'joueur');
      INSERT INTO user_teams (user_id, team_id) VALUES ('coach', 't1');
      INSERT INTO user_parents (user_id, parent_id) VALUES ('child', 'parent');
      INSERT INTO user_played_teams (user_id, team_id) VALUES ('child', 't1');
    `);
  });

  afterEach(() => {
    db.close();
  });

  // `listPayees` renumbers one `?`; a second would stay NULL without error.
  it('ne reçoit qu’un paramètre du fragment « enfant effectif »', () => {
    expect(EFFECTIVE_CHILD_SQL.split('?')).toHaveLength(2);
  });

  it('propose le parent d’un enfant majeur sans accès', async () => {
    db.exec(`
      UPDATE users SET email = NULL, password_hash = NULL, password_salt = NULL,
        password_iterations = NULL, birth_date = '2000-01-01'
      WHERE id = 'child'
    `);
    expect(await parentIds()).toEqual(['parent']);
  });

  it('écarte le parent le jour de la majorité de l’enfant avec accès, pas la veille', async () => {
    const setBirthDate = db.prepare(
      `UPDATE users SET birth_date = ? WHERE id = 'child'`,
    );

    setBirthDate.run(CUTOFF);
    expect(await parentIds()).toEqual([]);
    setBirthDate.run(addDays(CUTOFF, 1));
    expect(await parentIds()).toEqual(['parent']);
  });
});
