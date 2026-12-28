import { adultBirthDateCutoff } from '@pumas/shared-contracts';
import { UserRepository } from '../auth/users';
import { FakeD1Database } from '../testing/fake-bindings';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import { FamilyRepository } from './family-repository';

/**
 * The fake D1 re-implements the `link` statement; the same cases as
 * `family-sql.spec.ts` keep the double faithful for the endpoint specs.
 */
describe('FamilyRepository.link sur le faux D1', () => {
  let fake: FakeD1Database;
  let repo: FamilyRepository;
  const cutoff = adultBirthDateCutoff();

  beforeEach(async () => {
    fake = new FakeD1Database();
    repo = new FamilyRepository(fake as unknown as D1Database);
    for (const id of ['p1', 'p2', 'p3']) {
      await seedAccount(fake, { id, birthDate: yearsAgo(40) });
    }
    await seedAccount(fake, { id: 'kid', birthDate: yearsAgo(10) });
  });

  async function linkMinors(n: number) {
    for (let i = 0; i < n; i++) {
      await seedAccount(fake, { id: `m${i}`, birthDate: yearsAgo(10) });
      expect(await repo.link(`m${i}`, 'p1', cutoff)).toBe(true);
    }
  }

  it('relie deux parents puis refuse le troisième', async () => {
    expect(await repo.link('kid', 'p1', cutoff)).toBe(true);
    expect(await repo.link('kid', 'p2', cutoff)).toBe(true);
    expect(await repo.link('kid', 'p3', cutoff)).toBe(false);
    expect(await repo.parentIdsOf('kid')).toEqual(['p1', 'p2']);
  });

  it('refuse un onzième enfant effectif', async () => {
    await linkMinors(10);
    expect(await repo.link('kid', 'p1', cutoff)).toBe(false);
  });

  it('ne compte pas l’enfant majeur avec accès', async () => {
    await linkMinors(9);
    await seedAccount(fake, { id: 'adult', birthDate: yearsAgo(20) });
    fake.userParents.push({
      user_id: 'adult',
      parent_id: 'p1',
      created_at: new Date().toISOString(),
    });
    expect(await repo.link('kid', 'p1', cutoff)).toBe(true);
  });

  it('compte l’enfant majeur sans accès', async () => {
    await linkMinors(9);
    await seedAccount(fake, {
      id: 'adult',
      birthDate: yearsAgo(20),
      email: null,
    });
    fake.userParents.push({
      user_id: 'adult',
      parent_id: 'p1',
      created_at: new Date().toISOString(),
    });
    expect(await repo.link('kid', 'p1', cutoff)).toBe(false);
  });

  it('pose le rôle « Parent » au lien d’un enfant qui a un rôle, sans doublon', async () => {
    await repo.link('kid', 'p1', cutoff);
    expect(fake.userRoles).toEqual([]);

    fake.userRoles.push({ user_id: 'kid', role: 'joueur' });
    await repo.link('kid', 'p2', cutoff);
    await seedAccount(fake, { id: 'sister', birthDate: yearsAgo(8) });
    fake.userRoles.push({ user_id: 'sister', role: 'joueur' });
    await repo.link('sister', 'p2', cutoff);

    expect(fake.userRoles.filter((r) => r.role === 'parent')).toEqual([
      { user_id: 'p2', role: 'parent' },
    ]);
  });

  it('ne pose pas le rôle quand la limite est atteinte', async () => {
    fake.userRoles.push({ user_id: 'kid', role: 'joueur' });
    await repo.link('kid', 'p1', cutoff);
    await repo.link('kid', 'p2', cutoff);
    await repo.link('kid', 'p3', cutoff);
    expect(
      fake.userRoles.filter((r) => r.role === 'parent').map((r) => r.user_id),
    ).toEqual(['p1', 'p2']);
  });

  it('lève sur un lien vers soi-même et sur un doublon', async () => {
    await expect(repo.link('p1', 'p1', cutoff)).rejects.toThrow(/CHECK/);
    await repo.link('kid', 'p1', cutoff);
    await expect(repo.link('kid', 'p1', cutoff)).rejects.toThrow(/UNIQUE/);
  });
});

describe('UserRepository.updateAccount sur le faux D1', () => {
  let fake: FakeD1Database;
  const cutoff = adultBirthDateCutoff();

  beforeEach(async () => {
    fake = new FakeD1Database();
    await seedAccount(fake, { id: 'p1', birthDate: yearsAgo(40) });
  });

  function giveRole(id: string, birthDate: string) {
    return new UserRepository(fake as unknown as D1Database).updateAccount(
      id,
      {
        firstName: 'Lola',
        lastName: 'Etcheverry',
        birthDate,
        licenceNumber: null,
        roles: ['joueur'],
        teamIds: [],
        playedTeamIds: [],
      },
      { parentRoleCutoff: cutoff },
    );
  }

  const parentRoles = () => fake.userRoles.filter((r) => r.role === 'parent');

  it('pose « Parent » au parent d’un enfant mineur, sans doublon', async () => {
    const birthDate = yearsAgo(10);
    await seedAccount(fake, { id: 'kid', birthDate });
    seedLink(fake, 'kid', 'p1');

    await giveRole('kid', birthDate);
    expect(parentRoles()).toEqual([{ user_id: 'p1', role: 'parent' }]);

    await giveRole('kid', birthDate);
    expect(parentRoles()).toEqual([{ user_id: 'p1', role: 'parent' }]);
  });

  it('ne pose rien pour un enfant majeur avec accès', async () => {
    const birthDate = yearsAgo(20);
    await seedAccount(fake, { id: 'grown', birthDate });
    seedLink(fake, 'grown', 'p1');

    await giveRole('grown', birthDate);
    expect(parentRoles()).toEqual([]);
  });
});

describe('FamilyRepository.giveAccess sur le faux D1', () => {
  let fake: FakeD1Database;
  let repo: FamilyRepository;
  const password = { hash: 'h2', salt: 's2', iterations: 200 };
  const grownLink = { childId: 'grown', parentId: 'p1' };

  beforeEach(async () => {
    fake = new FakeD1Database();
    repo = new FamilyRepository(fake as unknown as D1Database);
    await seedAccount(fake, { id: 'p1', birthDate: yearsAgo(40) });
  });

  it('donne l’accès et efface les liens sur demande', async () => {
    await seedAccount(fake, {
      id: 'grown',
      birthDate: yearsAgo(18),
      email: null,
    });
    seedLink(fake, 'grown', 'p1');

    expect(
      await repo.giveAccess(grownLink, 'grown@x.fr', password, {
        dropLinks: true,
      }),
    ).toBe(true);

    expect(fake.users.find((u) => u.id === 'grown')?.email).toBe('grown@x.fr');
    expect(fake.userParents).toEqual([]);
  });

  it('ne touche ni un compte qui a déjà un accès, ni ses liens', async () => {
    await seedAccount(fake, { id: 'grown', birthDate: yearsAgo(18) });
    seedLink(fake, 'grown', 'p1');

    expect(
      await repo.giveAccess(grownLink, 'other@x.fr', password, {
        dropLinks: true,
      }),
    ).toBe(false);

    expect(fake.users.find((u) => u.id === 'grown')?.email).toBe('grown@x.fr');
    expect(fake.userParents).toEqual([
      expect.objectContaining({ user_id: 'grown', parent_id: 'p1' }),
    ]);
  });
});
