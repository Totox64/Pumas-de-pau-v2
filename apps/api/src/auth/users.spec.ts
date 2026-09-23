import { FakeD1Database } from '../testing/fake-bindings';
import { LicenceAlreadyUsedError, UserRepository, toAccountDto } from './users';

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
});
