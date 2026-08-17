import { UserRepository } from './users';
import { FakeD1Database } from '../testing/fake-bindings';

function makeRepo() {
  const db = new FakeD1Database();
  return {
    db,
    repo: new UserRepository(db as unknown as D1Database),
  };
}

describe('UserRepository (D1)', () => {
  it('crée un utilisateur avec le rôle par défaut membre-joueur (DT-005)', async () => {
    const { repo } = makeRepo();

    const user = await repo.create({
      email: 'alice@example.com',
      password: { hash: 'h', salt: 's', iterations: 100 },
    });

    expect(user.id).toEqual(expect.any(String));
    expect(user.email).toBe('alice@example.com');
    expect(user.role).toBe('membre-joueur');
  });

  it('normalise l’email en minuscules', async () => {
    const { repo } = makeRepo();

    const user = await repo.create({
      email: 'Bob@Example.COM',
      password: { hash: 'h', salt: 's', iterations: 100 },
    });

    expect(user.email).toBe('bob@example.com');
    expect(await repo.findByEmail('bob@example.com')).not.toBeNull();
  });

  it('signale un email déjà utilisé (contrainte UNIQUE)', async () => {
    const { repo } = makeRepo();
    await repo.create({
      email: 'dup@example.com',
      password: { hash: 'h', salt: 's', iterations: 100 },
    });

    await expect(
      repo.create({
        email: 'dup@example.com',
        password: { hash: 'h', salt: 's', iterations: 100 },
      })
    ).rejects.toThrow(/EMAIL_ALREADY_USED/);
  });

  it('retrouve un utilisateur par email avec son secret haché', async () => {
    const { repo } = makeRepo();
    await repo.create({
      email: 'carol@example.com',
      password: { hash: 'hashed', salt: 'salt', iterations: 42 },
    });

    const found = await repo.findByEmail('carol@example.com');

    expect(found?.password.hash).toBe('hashed');
    expect(found?.password.salt).toBe('salt');
    expect(found?.password.iterations).toBe(42);
  });

  it('retrouve un utilisateur par id', async () => {
    const { repo } = makeRepo();
    const created = await repo.create({
      email: 'dave@example.com',
      password: { hash: 'h', salt: 's', iterations: 100 },
    });

    const found = await repo.findById(created.id);

    expect(found?.email).toBe('dave@example.com');
  });

  it('met à jour le rôle d’un utilisateur', async () => {
    const { repo } = makeRepo();
    const created = await repo.create({
      email: 'erin@example.com',
      password: { hash: 'h', salt: 's', iterations: 100 },
    });

    const updated = await repo.updateRole(created.id, 'coach-staff');

    expect(updated?.role).toBe('coach-staff');
    expect((await repo.findById(created.id))?.role).toBe('coach-staff');
  });

  it('renvoie null en mettant à jour un utilisateur inexistant', async () => {
    const { repo } = makeRepo();

    expect(await repo.updateRole('missing-id', 'coach-staff')).toBeNull();
  });
});
