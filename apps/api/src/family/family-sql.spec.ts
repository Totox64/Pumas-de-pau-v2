import type { DatabaseSync } from 'node:sqlite';
import { adultBirthDateCutoff } from '@pumas/shared-contracts';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';
import { yearsAgo } from '../testing/family-seed';
import { FamilyRepository } from './family-repository';

/**
 * Runs the real `FamilyRepository` statements on real SQLite built from the
 * real migrations: the fake D1 re-implements them, so only this spec can
 * detect an error in the limits statement (DT-062).
 */
describe('FamilyRepository — SQL réel sur les migrations réelles', () => {
  let db: DatabaseSync;
  let repo: FamilyRepository;
  const cutoff = adultBirthDateCutoff();

  function addUser(id: string, birthDate: string, withAccess = true) {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date)
       VALUES (?, ?, ?, ?, ?, 'P', 'N', ?)`,
    ).run(
      id,
      withAccess ? `${id}@x.fr` : null,
      withAccess ? 'h' : null,
      withAccess ? 's' : null,
      withAccess ? 100 : null,
      birthDate,
    );
  }
  const rows = () =>
    db
      .prepare('SELECT user_id, parent_id FROM user_parents ORDER BY rowid')
      .all();

  beforeEach(() => {
    db = migratedDatabase();
    repo = new FamilyRepository(asD1(db));
    addUser('p1', yearsAgo(40));
    addUser('p2', yearsAgo(40));
    addUser('p3', yearsAgo(40));
    addUser('kid', yearsAgo(10));
  });

  afterEach(() => {
    db.close();
  });

  /** `n` linked minors `m0..m(n-1)` of `p1`. */
  async function linkMinors(n: number) {
    for (let i = 0; i < n; i++) {
      addUser(`m${i}`, yearsAgo(10));
      expect(await repo.link(`m${i}`, 'p1', cutoff)).toBe(true);
    }
  }

  it('relie un parent, puis un second', async () => {
    expect(await repo.link('kid', 'p2', cutoff)).toBe(true);
    expect(await repo.link('kid', 'p1', cutoff)).toBe(true);

    expect(await repo.parentIdsOf('kid')).toEqual(['p2', 'p1']);
    expect(await repo.isLinked('kid', 'p1')).toBe(true);
    expect(await repo.isLinked('kid', 'p3')).toBe(false);
    expect(await repo.allLinks()).toEqual([
      { childId: 'kid', parentId: 'p2' },
      { childId: 'kid', parentId: 'p1' },
    ]);
  });

  it('refuse un troisième parent', async () => {
    await repo.link('kid', 'p1', cutoff);
    await repo.link('kid', 'p2', cutoff);

    expect(await repo.link('kid', 'p3', cutoff)).toBe(false);
    expect(rows()).toHaveLength(2);
  });

  it('refuse un onzième enfant effectif', async () => {
    await linkMinors(10);

    expect(await repo.link('kid', 'p1', cutoff)).toBe(false);
  });

  it('ne compte pas l’enfant majeur avec accès dans les dix', async () => {
    await linkMinors(9);
    addUser('adult', yearsAgo(20));
    db.prepare(
      'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
    ).run('adult', 'p1');

    expect(await repo.link('kid', 'p1', cutoff)).toBe(true);
  });

  it('compte l’enfant majeur sans accès dans les dix', async () => {
    await linkMinors(9);
    addUser('adult', yearsAgo(20), false);
    db.prepare(
      'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
    ).run('adult', 'p1');

    expect(await repo.link('kid', 'p1', cutoff)).toBe(false);
  });

  it('childIdsOf rend le plus récent d’abord', async () => {
    await linkMinors(3);

    expect(await repo.childIdsOf('p1')).toEqual(['m2', 'm1', 'm0']);
  });

  it('unlink rend false quand le lien n’existe pas', async () => {
    expect(await repo.unlink('kid', 'p1')).toBe(false);

    await repo.link('kid', 'p1', cutoff);
    expect(await repo.unlink('kid', 'p1')).toBe(true);
    expect(rows()).toEqual([]);
  });

  it('la purge efface les seuls liens d’un enfant majeur avec accès', async () => {
    addUser('adult', yearsAgo(20));
    addUser('adultNoAccess', yearsAgo(20), false);
    for (const child of ['kid', 'adult', 'adultNoAccess']) {
      db.prepare(
        'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
      ).run(child, 'p1');
    }

    expect(await repo.purgeIneffectiveLinks(cutoff)).toBe(1);
    expect(rows().map((r) => r['user_id'])).toEqual(['kid', 'adultNoAccess']);
  });

  it('createChild crée le compte et son lien en un lot', async () => {
    const id = await repo.createChild({
      parentId: 'p1',
      firstName: 'Lola',
      lastName: 'Etcheverry',
      birthDate: yearsAgo(8),
      cutoff,
    });

    expect(id).not.toBeNull();
    expect(
      db
        .prepare(
          'SELECT first_name, email, password_hash FROM users WHERE id = ?',
        )
        .get(id as string),
    ).toEqual({ first_name: 'Lola', email: null, password_hash: null });
    expect(rows()).toEqual([{ user_id: id, parent_id: 'p1' }]);
  });

  it('createChild ne crée rien au onzième enfant', async () => {
    await linkMinors(10);
    const before = db.prepare('SELECT COUNT(*) AS n FROM users').get();

    const id = await repo.createChild({
      parentId: 'p1',
      firstName: 'Lola',
      lastName: 'Etcheverry',
      birthDate: yearsAgo(8),
      cutoff,
    });

    expect(id).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual(before);
    expect(rows()).toHaveLength(10);
  });

  it('updateChildIdentity remplace prénom, nom et date', async () => {
    await repo.updateChildIdentity('kid', {
      firstName: 'Nora',
      lastName: 'Iribarne',
      birthDate: yearsAgo(9),
    });

    expect(
      db
        .prepare(
          'SELECT first_name, last_name, birth_date FROM users WHERE id = ?',
        )
        .get('kid'),
    ).toEqual({
      first_name: 'Nora',
      last_name: 'Iribarne',
      birth_date: yearsAgo(9),
    });
  });
});
