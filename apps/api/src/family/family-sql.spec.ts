import type { DatabaseSync } from 'node:sqlite';
import { adultBirthDateCutoff } from '@pumas/shared-contracts';
import { EmailAlreadyUsedError } from '../auth/users';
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
  describe('accès de l’enfant', () => {
    const password = { hash: 'h2', salt: 's2', iterations: 200 };
    const access = (id: string) =>
      db
        .prepare(
          'SELECT email, password_hash, password_salt, password_iterations, session_generation FROM users WHERE id = ?',
        )
        .get(id);
    const count = (table: string, id: string) =>
      (
        db
          .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`)
          .get(id) as { n: number }
      ).n;
    function seedResetAndPush(id: string) {
      db.prepare(
        'INSERT INTO password_reset_requests (user_id, requested_at) VALUES (?, ?)',
      ).run(id, '2026-01-01T00:00:00.000Z');
      db.prepare(
        'INSERT INTO password_reset_links (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)',
      ).run(
        id,
        `t-${id}`,
        '2999-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      );
      db.prepare(
        "INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (?, ?, 'k', 'a')",
      ).run(`https://push/${id}`, id);
      db.prepare(
        "INSERT INTO push_outbox (endpoint, user_id, payload) VALUES (?, ?, '{}')",
      ).run(`https://push/${id}`, id);
    }

    it('giveAccess écrit email et mot de passe et efface les liens sur demande', async () => {
      addUser('free', yearsAgo(10), false);
      db.prepare(
        'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
      ).run('free', 'p1');

      expect(
        await repo.giveAccess('free', 'free@x.fr', password, {
          dropLinks: false,
        }),
      ).toBe(true);
      expect(access('free')).toEqual({
        email: 'free@x.fr',
        password_hash: 'h2',
        password_salt: 's2',
        password_iterations: 200,
        session_generation: 1,
      });
      expect(rows()).toHaveLength(1);

      addUser('grown', yearsAgo(18), false);
      db.prepare(
        'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
      ).run('grown', 'p1');
      await repo.giveAccess('grown', 'grown@x.fr', password, {
        dropLinks: true,
      });
      expect(rows().map((r) => r['user_id'])).toEqual(['free']);
    });

    it('giveAccess ne touche pas un compte qui a déjà un accès, ni ses liens', async () => {
      db.prepare(
        'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
      ).run('kid', 'p1');
      const before = access('kid');

      expect(
        await repo.giveAccess('kid', 'other@x.fr', password, {
          dropLinks: true,
        }),
      ).toBe(false);

      expect(access('kid')).toEqual(before);
      expect(rows()).toEqual([{ user_id: 'kid', parent_id: 'p1' }]);
    });

    it('giveAccess lève EmailAlreadyUsedError sur un doublon', async () => {
      addUser('free', yearsAgo(10), false);

      await expect(
        repo.giveAccess('free', 'p1@x.fr', password, { dropLinks: false }),
      ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
      expect(access('free')).toMatchObject({ email: null });
    });

    it('changeEmail remplace l’email et annule la réinitialisation', async () => {
      seedResetAndPush('kid');

      await repo.changeEmail('kid', 'new@x.fr');

      expect(access('kid')).toMatchObject({
        email: 'new@x.fr',
        password_hash: 'h',
        session_generation: 1,
      });
      expect(count('password_reset_requests', 'kid')).toBe(0);
      expect(count('password_reset_links', 'kid')).toBe(0);
      expect(count('push_subscriptions', 'kid')).toBe(1);
    });

    it('changeEmail ne donne pas d’accès à un compte qui n’en a pas', async () => {
      addUser('free', yearsAgo(10), false);

      await repo.changeEmail('free', 'free@x.fr');

      expect(access('free')).toMatchObject({
        email: null,
        session_generation: 0,
      });
    });

    it('changeEmail lève EmailAlreadyUsedError sur un doublon', async () => {
      await expect(repo.changeEmail('kid', 'p1@x.fr')).rejects.toBeInstanceOf(
        EmailAlreadyUsedError,
      );
      expect(access('kid')).toMatchObject({ email: 'kid@x.fr' });
    });

    it('removeAccess respecte le CHECK tout ou rien', async () => {
      seedResetAndPush('kid');
      db.prepare(
        "INSERT INTO user_roles (user_id, role) VALUES ('kid', 'coach')",
      ).run();
      db.prepare(
        'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
      ).run('kid', 'p1');

      await repo.removeAccess('kid');

      expect(access('kid')).toEqual({
        email: null,
        password_hash: null,
        password_salt: null,
        password_iterations: null,
        session_generation: 1,
      });
      expect(count('password_reset_requests', 'kid')).toBe(0);
      expect(count('password_reset_links', 'kid')).toBe(0);
      expect(count('push_subscriptions', 'kid')).toBe(0);
      expect(count('push_outbox', 'kid')).toBe(0);
      expect(count('user_roles', 'kid')).toBe(1);
      expect(rows()).toEqual([{ user_id: 'kid', parent_id: 'p1' }]);
    });
  });
});
