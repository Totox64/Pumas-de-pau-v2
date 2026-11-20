import { FakeD1Database } from '../testing/fake-bindings';
import {
  LicenceAlreadyUsedError,
  UserRepository,
  hasAccess,
  isUniqueViolation,
  toAccountDto,
} from './users';

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };

function makeRepo() {
  const db = new FakeD1Database();
  return { db, repo: new UserRepository(db as unknown as D1Database) };
}

async function seedAccount(repo: UserRepository, email: string) {
  return repo.create({
    email,
    password: PASSWORD,
    firstName: 'Sophie',
    lastName: 'Bidegain',
    birthDate: '1987-07-02',
  });
}

describe('UserRepository (comptes, rôles cumulables)', () => {
  it('crée un compte avec identité et SANS rôle', async () => {
    const { repo } = makeRepo();
    const user = await seedAccount(repo, 'Sophie@Example.COM');
    expect(user.email).toBe('sophie@example.com');
    expect(user.firstName).toBe('Sophie');
    expect(user.roles).toEqual([]);
    expect(user.teamIds).toEqual([]);
    expect(user.licenceNumber).toBeNull();
  });

  it('remplace rôles, équipes et champs éditables d’un coup', async () => {
    const { repo, db } = makeRepo();
    db.teams.push({
      id: 't1',
      category_id: 'c1',
      name: '15U',
      created_at: '',
      updated_at: '',
    });
    const user = await seedAccount(repo, 'a@x.fr');
    const updated = await repo.updateAccount(user.id, {
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      licenceNumber: 98233,
      categoryId: null,
      teamIds: ['t1'],
      roles: ['coach', 'officiel'],
    });
    expect(updated?.roles).toEqual(['coach', 'officiel']);
    expect(updated?.teamIds).toEqual(['t1']);
    expect(updated?.licenceNumber).toBe(98233);
    const again = await repo.updateAccount(user.id, {
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      licenceNumber: null,
      categoryId: null,
      teamIds: [],
      roles: [],
    });
    expect(again?.roles).toEqual([]);
    expect(again?.teamIds).toEqual([]);
  });

  it('signale une licence déjà portée par un autre compte', async () => {
    const { repo } = makeRepo();
    const a = await seedAccount(repo, 'a@x.fr');
    const b = await seedAccount(repo, 'b@x.fr');
    const base = {
      firstName: 'S',
      lastName: 'B',
      birthDate: '1987-07-02',
      categoryId: null,
      teamIds: [],
      roles: [],
    };
    await repo.updateAccount(a.id, { ...base, licenceNumber: 42 });
    await expect(
      repo.updateAccount(b.id, { ...base, licenceNumber: 42 }),
    ).rejects.toBeInstanceOf(LicenceAlreadyUsedError);
    expect(await repo.findByLicence(42, b.id)).toBe(a.id);
    expect(await repo.findByLicence(42, a.id)).toBeNull();
  });

  describe('contacts parents (dropGuardians)', () => {
    const adult = {
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1990-01-01',
      licenceNumber: null,
      categoryId: null,
      teamIds: [],
      roles: [],
    };

    function seedGuardian(db: FakeD1Database, userId: string) {
      db.userGuardians.push({
        user_id: userId,
        position: 0,
        first_name: 'Anne',
        last_name: 'B',
        phone: '0600000000',
        email: null,
      });
    }

    it('efface les contacts dans le batch de la mise à jour', async () => {
      const { repo, db } = makeRepo();
      const user = await seedAccount(repo, 'a@x.fr');
      seedGuardian(db, user.id);

      await repo.updateAccount(user.id, adult, { dropGuardians: true });

      expect(db.userGuardians).toEqual([]);
    });

    it('garde les contacts sans dropGuardians', async () => {
      const { repo, db } = makeRepo();
      const user = await seedAccount(repo, 'a@x.fr');
      seedGuardian(db, user.id);

      await repo.updateAccount(user.id, adult);

      expect(db.userGuardians).toHaveLength(1);
    });

    // The fake batch is not atomic (real D1 is): this pins the DELETE after
    // the UPDATE, so a refused update never reaches it.
    it('place l’effacement après la mise à jour, qui échoue d’abord', async () => {
      const { repo, db } = makeRepo();
      const a = await seedAccount(repo, 'a@x.fr');
      const b = await seedAccount(repo, 'b@x.fr');
      await repo.updateAccount(a.id, { ...adult, licenceNumber: 42 });
      seedGuardian(db, b.id);

      await expect(
        repo.updateAccount(
          b.id,
          { ...adult, licenceNumber: 42 },
          { dropGuardians: true },
        ),
      ).rejects.toBeInstanceOf(LicenceAlreadyUsedError);
      expect(db.userGuardians).toHaveLength(1);
    });
  });

  it('liste tous les comptes avec rôles et équipes agrégés, triés', async () => {
    const { repo } = makeRepo();
    const z = await repo.create({
      email: 'z@x.fr',
      password: PASSWORD,
      firstName: 'Z',
      lastName: 'Zed',
      birthDate: '1990-01-01',
    });
    await seedAccount(repo, 'a@x.fr');
    await repo.updateAccount(z.id, {
      firstName: 'Z',
      lastName: 'Zed',
      birthDate: '1990-01-01',
      licenceNumber: null,
      categoryId: null,
      teamIds: [],
      roles: ['bureau-admin'],
    });
    const all = await repo.list();
    expect(all.map((u) => u.lastName)).toEqual(['Bidegain', 'Zed']);
    expect(all[1].roles).toEqual(['bureau-admin']);
  });

  it('compte les bureau-admin et supprime un compte', async () => {
    const { repo } = makeRepo();
    const a = await seedAccount(repo, 'a@x.fr');
    await repo.updateAccount(a.id, {
      firstName: 'S',
      lastName: 'B',
      birthDate: '1987-07-02',
      licenceNumber: null,
      categoryId: null,
      teamIds: [],
      roles: ['bureau-admin'],
    });
    expect(await repo.countAdminsWithAccess()).toBe(1);
    expect(await repo.delete(a.id)).toBe(true);
    expect(await repo.delete(a.id)).toBe(false);
    expect(await repo.countAdminsWithAccess()).toBe(0);
  });

  it('toAccountDto calcule l’âge et ne fuit jamais le secret', async () => {
    const { repo } = makeRepo();
    const a = await seedAccount(repo, 'a@x.fr');
    const dto = toAccountDto(a, new Date('2026-09-06T00:00:00Z'));
    expect(dto.age).toBe(39);
    expect(dto).not.toHaveProperty('password');
  });

  it('idsWithRole renvoie les comptes portant exactement ce rôle', async () => {
    const { repo, db } = makeRepo();
    const admin = await seedAccount(repo, 'admin@x.fr');
    const admin2 = await seedAccount(repo, 'admin2@x.fr');
    const officialAdmin = await seedAccount(repo, 'oa@x.fr');
    await seedAccount(repo, 'sans-role@x.fr');
    db.userRoles.push(
      { user_id: admin.id, role: 'bureau-admin' },
      { user_id: admin.id, role: 'coach' },
      { user_id: admin2.id, role: 'bureau-admin' },
      { user_id: officialAdmin.id, role: 'officiel-admin' },
    );

    const ids = await repo.idsWithRole('bureau-admin');

    expect([...ids].sort()).toEqual([admin.id, admin2.id].sort());
  });

  it('idsWithRole renvoie une liste vide quand personne ne porte le rôle', async () => {
    const { repo } = makeRepo();
    await seedAccount(repo, 'sans-role@x.fr');
    await expect(repo.idsWithRole('bureau-admin')).resolves.toEqual([]);
  });
});

describe('UserRepository — diplômes', () => {
  it('un compte neuf n’a aucun diplôme ; replaceDiplomas remplace, dédoublonne, enregistre la date d’obtention et hydrate', async () => {
    const { db, repo } = makeRepo();
    const user = await seedAccount(repo, 'o@x.fr');
    expect(user.diplomas).toEqual([]);
    const held = [
      { code: 'AF1', obtainedAt: '2023-03-14' },
      { code: 'SF1', obtainedAt: null },
    ] as const;
    expect(
      await repo.replaceDiplomas(user.id, [
        { code: 'SF1', obtainedAt: null },
        { code: 'AF1', obtainedAt: '2023-03-14' },
        { code: 'AF1', obtainedAt: '2023-03-14' },
      ]),
    ).toEqual(held);
    expect(db.userDiplomas).toEqual([
      { user_id: user.id, diploma: 'SF1', obtained_at: null },
      { user_id: user.id, diploma: 'AF1', obtained_at: '2023-03-14' },
    ]);
    expect((await repo.findById(user.id))?.diplomas).toEqual(held);
    expect(await repo.diplomasOf(user.id)).toEqual(held);
    expect(await repo.replaceDiplomas(user.id, [])).toEqual([]);
    expect(
      await repo.replaceDiplomas('inconnu', [
        { code: 'AF1', obtainedAt: null },
      ]),
    ).toBeNull();
  });

  it('les diplômes détenus suivent l’ordre du contrat, pas l’ordre alphabétique', async () => {
    const { repo } = makeRepo();
    const user = await seedAccount(repo, 'o@x.fr');
    await repo.replaceDiplomas(user.id, [
      { code: 'SF1', obtainedAt: null },
      { code: 'AF2_B', obtainedAt: null },
      { code: 'UC_REGLE', obtainedAt: '2025-01-10' },
    ]);
    const order = ['UC_REGLE', 'AF2_B', 'SF1'];
    expect((await repo.diplomasOf(user.id)).map((d) => d.code)).toEqual(order);
    expect((await repo.findById(user.id))?.diplomas.map((d) => d.code)).toEqual(
      order,
    );
    expect((await repo.list())[0].diplomas.map((d) => d.code)).toEqual(order);
  });

  it('list() agrège les diplômes ; listOfficials() ne garde que les comptes portant officiel', async () => {
    const { repo } = makeRepo();
    const a = await seedAccount(repo, 'a@x.fr');
    const b = await seedAccount(repo, 'b@x.fr');
    await repo.updateAccount(a.id, {
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      licenceNumber: null,
      categoryId: null,
      teamIds: [],
      roles: ['officiel'],
    });
    await repo.replaceDiplomas(a.id, [
      { code: 'AF2_B', obtainedAt: '2022-06-01' },
    ]);
    await repo.replaceDiplomas(b.id, [{ code: 'SF1', obtainedAt: null }]);
    const all = await repo.list();
    expect(all.map((u) => [u.email, u.diplomas])).toEqual([
      ['a@x.fr', [{ code: 'AF2_B', obtainedAt: '2022-06-01' }]],
      ['b@x.fr', [{ code: 'SF1', obtainedAt: null }]],
    ]);
    expect((await repo.listOfficials()).map((u) => u.email)).toEqual([
      'a@x.fr',
    ]);
    expect(toAccountDto(all[0]).diplomas).toEqual([
      { code: 'AF2_B', obtainedAt: '2022-06-01' },
    ]);
  });
});

describe('isUniqueViolation', () => {
  const error = (column: string) =>
    new Error(
      `D1_ERROR: UNIQUE constraint failed: ${column}: SQLITE_CONSTRAINT`,
    );

  it('reconnaît la colonne exacte', () => {
    expect(isUniqueViolation(error('users.email'), 'users.email')).toBe(true);
  });

  it('ignore une autre colonne de même préfixe', () => {
    expect(isUniqueViolation(error('users.email_x'), 'users.email')).toBe(
      false,
    );
    expect(isUniqueViolation(error('usersXemail'), 'users.email')).toBe(false);
  });

  it('ignore ce qui n’est pas une Error', () => {
    expect(isUniqueViolation('users.email', 'users.email')).toBe(false);
  });
});

describe('comptes sans accès', () => {
  async function seedWithoutAccess(
    db: FakeD1Database,
    repo: UserRepository,
    email: string,
  ) {
    const user = await seedAccount(repo, email);
    const row = db.users.find((r) => r.id === user.id);
    if (!row) throw new Error('row not found');
    row.email = null;
    row.password_hash = null;
    row.password_salt = null;
    row.password_iterations = null;
    return user.id;
  }

  it('hasAccess est faux pour un compte sans email', async () => {
    const { db, repo } = makeRepo();
    const id = await seedWithoutAccess(db, repo, 'a@x.fr');
    const record = await repo.findById(id);
    expect(record?.email).toBeNull();
    expect(record?.password).toBeNull();
    expect(record && hasAccess(record)).toBe(false);
    const withAccess = await seedAccount(repo, 'b@x.fr');
    expect(hasAccess(withAccess)).toBe(true);
  });

  it('countAdminsWithAccess ignore un bureau-admin sans accès', async () => {
    const { db, repo } = makeRepo();
    const input = {
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      licenceNumber: null,
      categoryId: null,
      teamIds: [],
      roles: ['bureau-admin' as const],
    };
    const withAccess = await seedAccount(repo, 'a@x.fr');
    await repo.updateAccount(withAccess.id, input);
    const without = await seedWithoutAccess(db, repo, 'b@x.fr');
    await repo.updateAccount(without, input);
    expect(await repo.countAdminsWithAccess()).toBe(1);
  });
});
