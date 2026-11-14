import { hashPassword, verifyPassword } from '../auth/password';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import { EmailAlreadyUsedError, UserRepository } from '../auth/users';
import { FakeD1Database } from '../testing/fake-bindings';
import { ProfileRepository } from './profile-repository';

const PASSWORD = { hash: 'h', salt: 's', iterations: 100 };

function setup() {
  const db = new FakeD1Database();
  const d1 = db as unknown as D1Database;
  return {
    db,
    users: new UserRepository(d1),
    repo: new ProfileRepository(d1),
  };
}

function seed(users: UserRepository, email: string, birthDate = '2010-05-01') {
  return users.create({
    email,
    password: PASSWORD,
    firstName: 'Lea',
    lastName: 'Etcheverry',
    birthDate,
  });
}

function identity(email: string, birthDate = '2010-05-01') {
  return { firstName: 'Lea', lastName: 'Etcheverry', birthDate, email };
}

const PARENT = {
  firstName: 'Anne',
  lastName: 'Etcheverry',
  phone: '06 12 34 56 78',
  email: null,
};
const OTHER = {
  firstName: 'Paul',
  lastName: 'Etcheverry',
  phone: null,
  email: 'paul@example.com',
};

describe('ProfileRepository', () => {
  it('saveProfile remplace identité et contacts, puis les vide', async () => {
    const { repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    await repo.saveProfile(
      user.id,
      {
        firstName: 'Léa',
        lastName: 'Etche',
        birthDate: '2010-06-02',
        email: 'Lea.New@Example.com',
      },
      [PARENT, OTHER],
    );
    const saved = await users.findById(user.id);
    expect(saved?.firstName).toBe('Léa');
    expect(saved?.lastName).toBe('Etche');
    expect(saved?.birthDate).toBe('2010-06-02');
    expect(saved?.email).toBe('lea.new@example.com');
    expect(await repo.guardiansOf(user.id)).toEqual([PARENT, OTHER]);

    await repo.saveProfile(user.id, identity('lea.new@example.com'), [OTHER]);
    expect(await repo.guardiansOf(user.id)).toEqual([OTHER]);

    await repo.saveProfile(user.id, identity('lea.new@example.com'), []);
    expect(await repo.guardiansOf(user.id)).toEqual([]);
  });

  it('saveProfile vers l’email d’un autre compte lève EmailAlreadyUsedError', async () => {
    const { repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    await seed(users, 'taken@example.com');
    await expect(
      repo.saveProfile(user.id, identity('taken@example.com'), []),
    ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
  });

  it('setPassword incrémente la génération de session', async () => {
    const { repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    await repo.setPassword(user.id, await hashPassword('new-password-1'));
    expect(await users.sessionGeneration(user.id)).toBe(
      user.sessionGeneration + 1,
    );
  });

  it('setPassword change le hash', async () => {
    const { repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    await repo.setPassword(user.id, await hashPassword('new-password-1'));
    const saved = await users.findById(user.id);
    if (!saved) throw new Error('missing user');
    expect(await verifyPassword('new-password-1', saved.password)).toBe(true);
    expect(await verifyPassword('other-password', saved.password)).toBe(false);
  });

  it('setPassword supprime demande et lien du compte, pas ceux d’un autre', async () => {
    const { db, repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    const other = await seed(users, 'paul@example.com');
    const resets = new PasswordResetRepository(db as unknown as D1Database);
    const now = new Date();
    for (const [id, email] of [
      [user.id, 'lea@example.com'],
      [other.id, 'paul@example.com'],
    ]) {
      await resets.createLink({
        userId: id,
        tokenHash: `hash-${id}`,
        now: now.toISOString(),
        expiresAt: new Date(now.getTime() + 60_000).toISOString(),
        createdBy: id,
      });
      await resets.recordRequest(email, now.toISOString());
    }

    await repo.setPassword(user.id, await hashPassword('new-password-1'));

    expect(db.passwordResetRequests.map((r) => r.user_id)).toEqual([other.id]);
    expect(db.passwordResetLinks.map((r) => r.user_id)).toEqual([other.id]);
  });

  it('purgeAdultGuardians supprime les contacts nés au plus tard à la date limite', async () => {
    const { repo, users } = setup();
    const adult = await seed(users, 'adult@example.com', '2008-10-19');
    const minor = await seed(users, 'minor@example.com', '2008-10-20');
    await repo.saveProfile(
      adult.id,
      identity('adult@example.com', '2008-10-19'),
      [PARENT],
    );
    await repo.saveProfile(
      minor.id,
      identity('minor@example.com', '2008-10-20'),
      [PARENT],
    );
    expect(await repo.purgeAdultGuardians('2008-10-19')).toBe(1);
    expect(await repo.guardiansOf(adult.id)).toEqual([]);
    expect(await repo.guardiansOf(minor.id)).toEqual([PARENT]);
  });

  it('supprimer le compte supprime ses contacts', async () => {
    const { repo, users, db } = setup();
    const user = await seed(users, 'lea@example.com');
    await repo.saveProfile(user.id, identity('lea@example.com'), [PARENT]);
    await users.delete(user.id);
    expect(db.userGuardians).toEqual([]);
  });
});
