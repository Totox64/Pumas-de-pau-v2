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

  const linkRow = (child: string, parent: string) =>
    db
      .prepare('INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)')
      .run(child, parent);
  const kidLink = { childId: 'kid', parentId: 'p1' };
  const identity = (id: string) =>
    db
      .prepare(
        'SELECT first_name, last_name, birth_date FROM users WHERE id = ?',
      )
      .get(id);

  it('linksOf lit les liens des seuls enfants demandés, du plus ancien au plus récent', async () => {
    addUser('other', yearsAgo(10));
    linkRow('kid', 'p2');
    linkRow('kid', 'p1');
    linkRow('other', 'p1');

    expect(await repo.linksOf(['kid'])).toEqual([
      { childId: 'kid', parentId: 'p2' },
      { childId: 'kid', parentId: 'p1' },
    ]);
    expect(await repo.linksOf([])).toEqual([]);
  });

  const contacts = (id: string) =>
    db
      .prepare(
        'SELECT phone, address_street, address_postal_code, address_city, emergency_contact1_name, emergency_contact1_phone, emergency_contact2_name, emergency_contact2_phone FROM users WHERE id = ?',
      )
      .get(id);
  const update = {
    firstName: 'Nora',
    lastName: 'Iribarne',
    birthDate: yearsAgo(9),
  };
  const contactDetails = {
    phone: '0612345678',
    address: { street: '1 rue des Pumas', postalCode: '64000', city: 'Pau' },
    enteredContacts: [
      { name: 'Alice Martin', phone: '0511223344' },
      { name: 'Bob Martin', phone: '+34600111222' },
    ],
  };

  it('updateChild remplace prénom, nom et date, coordonnées intactes sans groupe', async () => {
    linkRow('kid', 'p1');
    const before = contacts('kid');

    expect(await repo.updateChild(kidLink, update)).toBe(true);

    expect(identity('kid')).toEqual({
      first_name: 'Nora',
      last_name: 'Iribarne',
      birth_date: yearsAgo(9),
    });
    expect(contacts('kid')).toEqual(before);
  });

  it('updateChild avec le groupe écrit les 8 colonnes des coordonnées', async () => {
    linkRow('kid', 'p1');

    expect(await repo.updateChild(kidLink, { ...update, contactDetails })).toBe(
      true,
    );

    expect(contacts('kid')).toEqual({
      phone: '0612345678',
      address_street: '1 rue des Pumas',
      address_postal_code: '64000',
      address_city: 'Pau',
      emergency_contact1_name: 'Alice Martin',
      emergency_contact1_phone: '0511223344',
      emergency_contact2_name: 'Bob Martin',
      emergency_contact2_phone: '+34600111222',
    });
  });

  it('updateChild n’écrit rien sans le lien, ni identité ni coordonnées', async () => {
    const before = { identity: identity('kid'), contacts: contacts('kid') };

    expect(await repo.updateChild(kidLink, { ...update, contactDetails })).toBe(
      false,
    );
    expect({ identity: identity('kid'), contacts: contacts('kid') }).toEqual(
      before,
    );
  });

  it('deleteChild supprime le compte, seulement par son lien', async () => {
    expect(await repo.deleteChild(kidLink)).toBe(false);
    expect(identity('kid')).toBeDefined();

    linkRow('kid', 'p1');
    expect(await repo.deleteChild(kidLink)).toBe(true);
    expect(identity('kid')).toBeUndefined();
    expect(rows()).toEqual([]);
  });

  describe('rôle « Parent » (DF-021)', () => {
    const rolesOf = (id: string) =>
      db
        .prepare('SELECT role FROM user_roles WHERE user_id = ? ORDER BY role')
        .all(id)
        .map((r) => r['role']);
    const addRole = (id: string, role: string) =>
      db
        .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
        .run(id, role);
    const generationOf = (id: string) =>
      db
        .prepare('SELECT session_generation AS g FROM users WHERE id = ?')
        .get(id)?.['g'];
    const lola = () => ({
      parentId: 'p1',
      firstName: 'Lola',
      lastName: 'Etcheverry',
      birthDate: yearsAgo(8),
      cutoff,
    });

    beforeEach(() => {
      addRole('kid', 'joueur');
    });

    it('link d’un enfant qui a un rôle le pose sur le seul parent, sans révoquer ses sessions', async () => {
      await repo.link('kid', 'p1', cutoff);

      expect(rolesOf('p1')).toEqual(['parent']);
      expect(rolesOf('kid')).toEqual(['joueur']);
      expect(rolesOf('p2')).toEqual([]);
      expect(generationOf('p1')).toBe(0);
    });

    it('link d’un enfant sans rôle ne pose rien', async () => {
      db.prepare("DELETE FROM user_roles WHERE user_id = 'kid'").run();

      expect(await repo.link('kid', 'p1', cutoff)).toBe(true);

      expect(rolesOf('p1')).toEqual([]);
    });

    it('createChild ne pose rien : l’enfant créé n’a pas de rôle', async () => {
      expect(await repo.createChild(lola())).not.toBeNull();

      expect(rolesOf('p1')).toEqual([]);
    });

    it('un parent déjà porteur du rôle n’a pas de doublon et rien n’échoue', async () => {
      addRole('p1', 'parent');

      expect(await repo.link('kid', 'p1', cutoff)).toBe(true);
      expect(await repo.createChild(lola())).not.toBeNull();

      expect(rolesOf('p1')).toEqual(['parent']);
    });

    it('les autres rôles sont conservés', async () => {
      addRole('p1', 'coach');
      addRole('p1', 'joueur');

      await repo.link('kid', 'p1', cutoff);

      expect(rolesOf('p1')).toEqual(['coach', 'joueur', 'parent']);
    });

    it('rien n’est posé quand la limite de parents est atteinte', async () => {
      await repo.link('kid', 'p1', cutoff);
      await repo.link('kid', 'p2', cutoff);

      expect(await repo.link('kid', 'p3', cutoff)).toBe(false);
      expect(rolesOf('p3')).toEqual([]);
    });

    it('rien n’est posé quand la limite d’enfants est atteinte', async () => {
      await linkMinors(10);
      db.prepare("DELETE FROM user_roles WHERE user_id = 'p1'").run();

      expect(await repo.link('kid', 'p1', cutoff)).toBe(false);
      expect(await repo.createChild(lola())).toBeNull();

      expect(rolesOf('p1')).toEqual([]);
    });

    it('le rôle reste quand le dernier lien disparaît', async () => {
      await repo.link('kid', 'p1', cutoff);
      await repo.unlink('kid', 'p1');
      expect(rolesOf('p1')).toEqual(['parent']);

      await repo.link('kid', 'p1', cutoff);
      await repo.deleteChild(kidLink);
      expect(rolesOf('p1')).toEqual(['parent']);

      addUser('adult', yearsAgo(20));
      linkRow('adult', 'p1');
      expect(await repo.purgeIneffectiveLinks(cutoff)).toBe(1);
      expect(rolesOf('p1')).toEqual(['parent']);
    });

    it('un nouveau lien repose le rôle retiré', async () => {
      await repo.link('kid', 'p1', cutoff);
      db.prepare("DELETE FROM user_roles WHERE user_id = 'p1'").run();
      addUser('sister', yearsAgo(8));
      addRole('sister', 'joueur');

      await repo.link('sister', 'p1', cutoff);

      expect(rolesOf('p1')).toEqual(['parent']);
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
    const freeLink = { childId: 'free', parentId: 'p1' };

    it('giveAccess écrit email et mot de passe et efface les liens sur demande', async () => {
      addUser('free', yearsAgo(10), false);
      linkRow('free', 'p1');

      expect(
        await repo.giveAccess(freeLink, 'free@x.fr', password, {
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
      linkRow('grown', 'p1');
      await repo.giveAccess(
        { childId: 'grown', parentId: 'p1' },
        'grown@x.fr',
        password,
        { dropLinks: true },
      );
      expect(rows().map((r) => r['user_id'])).toEqual(['free']);
    });

    it('giveAccess ne touche pas un compte qui a déjà un accès, ni ses liens', async () => {
      linkRow('kid', 'p1');
      const before = access('kid');

      expect(
        await repo.giveAccess(kidLink, 'other@x.fr', password, {
          dropLinks: true,
        }),
      ).toBe(false);

      expect(access('kid')).toEqual(before);
      expect(rows()).toEqual([{ user_id: 'kid', parent_id: 'p1' }]);
    });

    it('giveAccess n’écrit rien sans le lien, ni ne touche les autres liens', async () => {
      addUser('free', yearsAgo(18), false);
      linkRow('free', 'p2');

      expect(
        await repo.giveAccess(freeLink, 'free@x.fr', password, {
          dropLinks: true,
        }),
      ).toBe(false);

      expect(access('free')).toMatchObject({ email: null });
      expect(rows()).toEqual([{ user_id: 'free', parent_id: 'p2' }]);
    });

    it('giveAccess lève EmailAlreadyUsedError sur un doublon', async () => {
      addUser('free', yearsAgo(10), false);
      linkRow('free', 'p1');

      await expect(
        repo.giveAccess(freeLink, 'p1@x.fr', password, { dropLinks: false }),
      ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
      expect(access('free')).toMatchObject({ email: null });
    });

    it('changeEmail remplace l’email et annule la réinitialisation', async () => {
      linkRow('kid', 'p1');
      seedResetAndPush('kid');

      expect(await repo.changeEmail(kidLink, 'new@x.fr')).toBe(true);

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
      linkRow('free', 'p1');

      expect(await repo.changeEmail(freeLink, 'free@x.fr')).toBe(false);

      expect(access('free')).toMatchObject({
        email: null,
        session_generation: 0,
      });
    });

    it('changeEmail ne touche ni l’email ni la réinitialisation sans le lien', async () => {
      seedResetAndPush('kid');

      expect(await repo.changeEmail(kidLink, 'new@x.fr')).toBe(false);

      expect(access('kid')).toMatchObject({
        email: 'kid@x.fr',
        session_generation: 0,
      });
      expect(count('password_reset_requests', 'kid')).toBe(1);
      expect(count('password_reset_links', 'kid')).toBe(1);
    });

    it('changeEmail lève EmailAlreadyUsedError sur un doublon', async () => {
      linkRow('kid', 'p1');

      await expect(repo.changeEmail(kidLink, 'p1@x.fr')).rejects.toBeInstanceOf(
        EmailAlreadyUsedError,
      );
      expect(access('kid')).toMatchObject({ email: 'kid@x.fr' });
    });

    it('removeAccess respecte le CHECK tout ou rien', async () => {
      seedResetAndPush('kid');
      db.prepare(
        "INSERT INTO user_roles (user_id, role) VALUES ('kid', 'coach')",
      ).run();
      linkRow('kid', 'p1');

      expect(await repo.removeAccess(kidLink)).toBe(true);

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

    it('removeAccess ne touche à rien sans le lien', async () => {
      seedResetAndPush('kid');
      const before = access('kid');

      expect(await repo.removeAccess(kidLink)).toBe(false);

      expect(access('kid')).toEqual(before);
      expect(count('password_reset_requests', 'kid')).toBe(1);
      expect(count('password_reset_links', 'kid')).toBe(1);
      expect(count('push_subscriptions', 'kid')).toBe(1);
    });
  });
});
