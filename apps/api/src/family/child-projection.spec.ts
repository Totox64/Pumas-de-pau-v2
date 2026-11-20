import { FakeD1Database } from '../testing/fake-bindings';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import { UserRepository } from '../auth/users';
import type { Bindings } from '../bindings';
import { loadChild, toChildDto } from './child-projection';

describe('projection d’un enfant', () => {
  let fake: FakeD1Database;
  let env: Bindings;

  beforeEach(async () => {
    fake = new FakeD1Database();
    env = { DB: fake } as unknown as Bindings;
    await seedAccount(fake, {
      id: 'parent',
      firstName: 'Anne',
      lastName: 'Dupont',
      birthDate: yearsAgo(40),
    });
  });

  async function record(id: string) {
    const user = await new UserRepository(
      fake as unknown as D1Database,
    ).findById(id);
    if (!user) throw new Error(`missing ${id}`);
    return user;
  }

  function userRow(id: string) {
    const row = fake.users.find((u) => u.id === id);
    if (!row) throw new Error(`missing ${id}`);
    return row;
  }

  it('un mineur porte identité, club, accès et autre parent', async () => {
    await seedAccount(fake, {
      id: 'other',
      firstName: 'Paul',
      lastName: 'Martin',
      birthDate: yearsAgo(42),
    });
    await seedAccount(fake, {
      id: 'kid',
      firstName: 'Léo',
      lastName: 'Dupont',
      birthDate: yearsAgo(12),
      email: 'leo@x.fr',
      roles: ['bureau-admin'],
    });
    fake.categories.push({
      id: 'c1',
      name: 'U12',
      created_at: '',
      updated_at: '',
    });
    fake.teams.push({
      id: 't1',
      category_id: 'c1',
      name: 'U12 A',
      created_at: '',
      updated_at: '',
    });
    fake.userTeams.push({ user_id: 'kid', team_id: 't1' });
    Object.assign(userRow('kid'), { category_id: 'c1', licence_number: 4242 });
    seedLink(fake, 'kid', 'parent');
    seedLink(fake, 'kid', 'other');

    const dto = await loadChild(env, 'parent', await record('kid'));

    expect(dto).toEqual({
      id: 'kid',
      firstName: 'Léo',
      lastName: 'Dupont',
      birthDate: yearsAgo(12),
      age: 12,
      minor: true,
      email: 'leo@x.fr',
      category: { id: 'c1', name: 'U12' },
      teams: [{ id: 't1', name: 'U12 A' }],
      licenceNumber: 4242,
      otherParent: { firstName: 'Paul', lastName: 'Martin' },
      lastBureauAdmin: true,
    });
    expect(Object.keys(dto).sort()).toEqual(
      [
        'id',
        'firstName',
        'lastName',
        'birthDate',
        'age',
        'minor',
        'email',
        'category',
        'teams',
        'licenceNumber',
        'otherParent',
        'lastBureauAdmin',
      ].sort(),
    );
  });

  it('un majeur sans accès ne porte que son identité', async () => {
    await seedAccount(fake, {
      id: 'adult',
      birthDate: yearsAgo(30),
      email: null,
    });
    Object.assign(userRow('adult'), { licence_number: 77 });
    seedLink(fake, 'adult', 'parent');

    const dto = await loadChild(env, 'parent', await record('adult'));

    expect(dto).toMatchObject({
      id: 'adult',
      minor: false,
      email: null,
      category: null,
      teams: [],
      licenceNumber: null,
      otherParent: null,
      lastBureauAdmin: false,
    });
  });

  it('lastBureauAdmin vrai pour le seul bureau-admin avec accès', async () => {
    await seedAccount(fake, {
      id: 'kid',
      birthDate: yearsAgo(12),
      roles: ['bureau-admin'],
    });
    seedLink(fake, 'kid', 'parent');
    expect(
      (await loadChild(env, 'parent', await record('kid'))).lastBureauAdmin,
    ).toBe(true);

    await seedAccount(fake, {
      id: 'boss',
      birthDate: yearsAgo(50),
      roles: ['bureau-admin'],
    });
    expect(
      (await loadChild(env, 'parent', await record('kid'))).lastBureauAdmin,
    ).toBe(false);
  });

  it('toChildDto ne rend jamais roles ni diplômes', async () => {
    await seedAccount(fake, {
      id: 'kid',
      birthDate: yearsAgo(12),
      roles: ['coach'],
    });
    const dto = toChildDto({
      child: await record('kid'),
      category: null,
      teams: [],
      otherParent: null,
      lastBureauAdmin: false,
      now: new Date(),
    });
    expect(dto).not.toHaveProperty('roles');
    expect(dto).not.toHaveProperty('diplomas');
  });
});
