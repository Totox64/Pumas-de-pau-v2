import type { DatabaseSync } from 'node:sqlite';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { UserRepository } from './users';

/**
 * Runs `UserRepository.findByIds` on real SQLite built from the real
 * migrations: the fake D1 re-implements its `json_each` statements, so only
 * this spec can detect an error in them.
 */
describe('UserRepository.findByIds — SQL réel sur les migrations réelles', () => {
  let db: DatabaseSync;
  let repo: UserRepository;

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Ana', 'Etcheverry', '1987-07-02'),
        ('b', NULL, NULL, NULL, NULL, 'Beñat', 'Etcheverry', '2016-03-01'),
        ('c', 'c@x.fr', 'h', 's', 100, 'Carla', 'Iribarne', '1990-01-01');
      INSERT INTO categories (id, name) VALUES ('cat', 'U12');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'cat', 'U12 mixte');
      INSERT INTO user_roles (user_id, role) VALUES ('a', 'coach'), ('a', 'bureau-admin'), ('c', 'coach');
      INSERT INTO user_teams (user_id, team_id) VALUES ('b', 't1');
      INSERT INTO user_diplomas (user_id, diploma, obtained_at) VALUES ('a', 'AF1', '2024-05-01');
    `);
    repo = new UserRepository(asD1(db));
  });

  afterEach(() => {
    db.close();
  });

  it('renvoie les comptes demandés dans l’ordre des ids, rôles, équipes et diplômes agrégés', async () => {
    const found = await repo.findByIds(['b', 'missing', 'a']);

    expect(found.map((u) => u.id)).toEqual(['b', 'a']);
    expect(found[0]).toMatchObject({ email: null, teamIds: ['t1'], roles: [] });
    expect(found[1]).toMatchObject({
      roles: ['bureau-admin', 'coach'],
      teamIds: [],
      diplomas: [{ code: 'AF1', obtainedAt: '2024-05-01' }],
    });
  });

  it('ne lit rien pour une liste vide', async () => {
    expect(await repo.findByIds([])).toEqual([]);
  });
});
