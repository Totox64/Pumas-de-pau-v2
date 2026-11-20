import { adultBirthDateCutoff } from '@pumas/shared-contracts';
import { FakeD1Database } from '../testing/fake-bindings';
import { seedAccount, yearsAgo } from '../testing/family-seed';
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

  it('lève sur un lien vers soi-même et sur un doublon', async () => {
    await expect(repo.link('p1', 'p1', cutoff)).rejects.toThrow(/CHECK/);
    await repo.link('kid', 'p1', cutoff);
    await expect(repo.link('kid', 'p1', cutoff)).rejects.toThrow(/UNIQUE/);
  });
});
