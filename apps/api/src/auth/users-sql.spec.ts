import type { DatabaseSync } from 'node:sqlite';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { UserRepository, type UpdateAccountInput } from './users';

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

describe('UserRepository — équipes jouées, SQL réel sur les migrations réelles', () => {
  let db: DatabaseSync;
  let repo: UserRepository;

  const input = (over: Partial<UpdateAccountInput>): UpdateAccountInput => ({
    firstName: 'Ana',
    lastName: 'Etcheverry',
    birthDate: '1987-07-02',
    licenceNumber: null,
    categoryId: null,
    teamIds: [],
    roles: ['joueur'],
    playedTeamIds: [],
    ...over,
  });

  const inviteeEvents = (): string[] =>
    (
      db
        .prepare('SELECT event_id FROM event_invitees ORDER BY event_id')
        .all() as { event_id: string }[]
    ).map((r) => r.event_id);

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES
        ('a', 'a@x.fr', 'h', 's', 100, 'Ana', 'Etcheverry', '1987-07-02');
      INSERT INTO categories (id, name) VALUES ('cat', 'U12');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'cat', 'U12 A'), ('t2', 'cat', 'U12 B');
      INSERT INTO user_roles (user_id, role) VALUES ('a', 'joueur');
      INSERT INTO user_played_teams (user_id, team_id) VALUES ('a', 't1'), ('a', 't2');
      INSERT INTO user_teams (user_id, team_id) VALUES ('a', 't1');
      INSERT INTO events (id, team_id, type, starts_at, ends_at, invitees_frozen_at) VALUES
        ('e1-open', 't1', 'entrainement', '2099-01-01T18:00', '2099-01-01T19:00', NULL),
        ('e1-frozen', 't1', 'entrainement', '2099-01-02T18:00', '2099-01-02T19:00', '2099-01-02T17:00'),
        ('e1-past', 't1', 'entrainement', '2020-01-02T18:00', '2020-01-02T19:00', '2020-01-02T18:00'),
        ('e2-open', 't2', 'entrainement', '2099-01-03T18:00', '2099-01-03T19:00', NULL);
      INSERT INTO event_invitees (event_id, user_id, status) VALUES
        ('e1-open', 'a', 'present'), ('e1-frozen', 'a', 'present'), ('e1-past', 'a', 'present'),
        ('e2-open', 'a', 'absent');
    `);
    repo = new UserRepository(asD1(db));
  });

  afterEach(() => {
    db.close();
  });

  it('les équipes jouées sont indépendantes des équipes coachées', async () => {
    const user = await repo.findById('a');

    expect(user?.teamIds).toEqual(['t1']);
    expect(user?.playedTeamIds.sort()).toEqual(['t1', 't2']);
    expect((await repo.findByIds(['a']))[0].playedTeamIds.sort()).toEqual([
      't1',
      't2',
    ]);
    expect((await repo.list())[0].playedTeamIds.sort()).toEqual(['t1', 't2']);
  });

  it('quitter une équipe efface les réponses à venir, figées comprises (évènement reporté), et garde le passé figé', async () => {
    const updated = await repo.updateAccount(
      'a',
      input({ teamIds: ['t1'], playedTeamIds: ['t2'] }),
    );

    expect(updated?.playedTeamIds).toEqual(['t2']);
    expect(inviteeEvents()).toEqual(['e1-past', 'e2-open']);
  });

  it('perdre le rôle joueur efface toutes les réponses à venir', async () => {
    await repo.updateAccount('a', input({ roles: [], playedTeamIds: [] }));

    expect(inviteeEvents()).toEqual(['e1-past']);
  });
});
