import { FakeD1Database } from '../testing/fake-bindings';
import {
  LicenceAlreadyUsedError,
  UserRepository,
  toAccountDto,
  toOfficialAccountDto,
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
      roles: ['coach', 'joueur'],
    });
    expect(updated?.roles).toEqual(['coach', 'joueur']);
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
    expect(await repo.countAdmins()).toBe(1);
    expect(await repo.delete(a.id)).toBe(true);
    expect(await repo.delete(a.id)).toBe(false);
    expect(await repo.countAdmins()).toBe(0);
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
  it('un compte neuf n’a aucun diplôme ; replaceDiplomas remplace, dédoublonne et hydrate', async () => {
    const { repo } = makeRepo();
    const user = await seedAccount(repo, 'o@x.fr');
    expect(user.diplomas).toEqual([]);
    expect(await repo.replaceDiplomas(user.id, ['SF1', 'AF1', 'AF1'])).toEqual([
      'AF1',
      'SF1',
    ]);
    expect((await repo.findById(user.id))?.diplomas).toEqual(['AF1', 'SF1']);
    expect(await repo.diplomasOf(user.id)).toEqual(['AF1', 'SF1']);
    expect(await repo.replaceDiplomas(user.id, [])).toEqual([]);
    expect(await repo.replaceDiplomas('inconnu', ['AF1'])).toBeNull();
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
      roles: ['officiel', 'joueur'],
    });
    await repo.replaceDiplomas(a.id, ['AF2_B']);
    await repo.replaceDiplomas(b.id, ['SF1']);
    const all = await repo.list();
    expect(all.map((u) => [u.email, u.diplomas])).toEqual([
      ['a@x.fr', ['AF2_B']],
      ['b@x.fr', ['SF1']],
    ]);
    expect((await repo.listOfficials()).map((u) => u.email)).toEqual([
      'a@x.fr',
    ]);
    expect(toAccountDto(all[0]).diplomas).toEqual(['AF2_B']);
    expect(toOfficialAccountDto(all[0])).toEqual({
      id: a.id,
      email: 'a@x.fr',
      firstName: 'Sophie',
      lastName: 'Bidegain',
      diplomas: ['AF2_B'],
    });
  });
});
