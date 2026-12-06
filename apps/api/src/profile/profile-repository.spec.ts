import { vi } from 'vitest';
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

describe('ProfileRepository', () => {
  it('saveProfile remplace l’identité et normalise l’email', async () => {
    const { repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    await repo.saveProfile(user.id, {
      firstName: 'Léa',
      lastName: 'Etche',
      birthDate: '2010-06-02',
      email: 'Lea.New@Example.com',
    });
    const saved = await users.findById(user.id);
    expect(saved?.firstName).toBe('Léa');
    expect(saved?.lastName).toBe('Etche');
    expect(saved?.birthDate).toBe('2010-06-02');
    expect(saved?.email).toBe('lea.new@example.com');
  });

  it('saveProfile vers l’email d’un autre compte lève EmailAlreadyUsedError', async () => {
    const { repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    await seed(users, 'taken@example.com');
    await expect(
      repo.saveProfile(user.id, identity('taken@example.com')),
    ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
  });

  it('saveProfile avec coordonnées : identité puis coordonnées en un seul batch', async () => {
    const { db, repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    const batch = vi.spyOn(db, 'batch');
    await repo.saveProfile(user.id, identity('lea@example.com'), {
      phone: '0645217890',
      address: {
        street: '12 rue des Pyrénées',
        postalCode: '64000',
        city: 'Pau',
      },
      enteredContacts: [
        { name: 'Jean Bidegain', phone: '0612345678' },
        { name: 'Ana Etche', phone: '+34612345678' },
      ],
    });
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0]).toHaveLength(2);
    expect((await users.findById(user.id))?.contactDetails).toEqual({
      phone: '0645217890',
      address: {
        street: '12 rue des Pyrénées',
        postalCode: '64000',
        city: 'Pau',
      },
      enteredContacts: [
        { name: 'Jean Bidegain', phone: '0612345678' },
        { name: 'Ana Etche', phone: '+34612345678' },
      ],
    });
  });

  it('saveProfile sans coordonnées laisse les colonnes intactes', async () => {
    const { db, repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    db.users[0].phone = '0645217890';
    db.users[0].emergency_contact1_name = 'Jean Bidegain';
    db.users[0].emergency_contact1_phone = '0612345678';
    await repo.saveProfile(user.id, identity('lea@example.com'));
    expect(db.users[0]).toMatchObject({
      phone: '0645217890',
      emergency_contact1_name: 'Jean Bidegain',
      emergency_contact1_phone: '0612345678',
    });
  });

  it('saveProfile avec coordonnées vers l’email d’un autre compte lève EmailAlreadyUsedError', async () => {
    const { repo, users } = setup();
    const user = await seed(users, 'lea@example.com');
    await seed(users, 'taken@example.com');
    await expect(
      repo.saveProfile(user.id, identity('taken@example.com'), {
        phone: '0645217890',
        address: null,
        enteredContacts: [],
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
    expect((await users.findById(user.id))?.contactDetails.phone).toBeNull();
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
    if (!saved?.password) throw new Error('missing user');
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
      });
      await resets.recordRequest(email, now.toISOString());
    }

    await repo.setPassword(user.id, await hashPassword('new-password-1'));

    expect(db.passwordResetRequests.map((r) => r.user_id)).toEqual([other.id]);
    expect(db.passwordResetLinks.map((r) => r.user_id)).toEqual([other.id]);
  });
});
