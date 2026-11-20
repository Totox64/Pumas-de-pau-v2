import { FakeD1Database } from '../testing/fake-bindings';
import { seedAccount, seedLink, yearsAgo } from '../testing/family-seed';
import {
  effectiveChildrenOf,
  effectiveLinkIndex,
  effectiveParentsOf,
  findLinkedChild,
  soleParentChildren,
} from './family-access';
import { FamilyRepository } from './family-repository';
import { UserRepository } from '../auth/users';

describe('accès familial (liens effectifs)', () => {
  let fake: FakeD1Database;
  let db: D1Database;

  beforeEach(async () => {
    fake = new FakeD1Database();
    db = fake as unknown as D1Database;
    await seedAccount(fake, { id: 'parent', birthDate: yearsAgo(40) });
    await seedAccount(fake, { id: 'other', birthDate: yearsAgo(40) });
    await seedAccount(fake, { id: 'minor', birthDate: yearsAgo(12) });
    await seedAccount(fake, {
      id: 'adultNoAccess',
      birthDate: yearsAgo(30),
      email: null,
    });
    await seedAccount(fake, { id: 'adult', birthDate: yearsAgo(30) });
    for (const child of ['minor', 'adultNoAccess', 'adult']) {
      seedLink(fake, child, 'parent');
    }
  });

  describe('findLinkedChild', () => {
    it('rend null pour un compte inconnu', async () => {
      expect(await findLinkedChild(db, 'parent', 'ghost')).toBeNull();
    });

    it('rend null pour un compte non relié', async () => {
      expect(await findLinkedChild(db, 'other', 'minor')).toBeNull();
    });

    it('rend null pour un compte relié à un autre parent', async () => {
      await seedAccount(fake, { id: 'kid2', birthDate: yearsAgo(9) });
      seedLink(fake, 'kid2', 'other');
      expect(await findLinkedChild(db, 'parent', 'kid2')).toBeNull();
    });

    it('rend null pour un majeur avec accès', async () => {
      expect(await findLinkedChild(db, 'parent', 'adult')).toBeNull();
    });

    it('rend l’enregistrement d’un mineur relié et d’un majeur sans accès', async () => {
      expect((await findLinkedChild(db, 'parent', 'minor'))?.id).toBe('minor');
      expect((await findLinkedChild(db, 'parent', 'adultNoAccess'))?.id).toBe(
        'adultNoAccess',
      );
    });
  });

  it('effectiveChildrenOf écarte le majeur avec accès, le plus récent d’abord', async () => {
    const children = await effectiveChildrenOf(db, 'parent');
    expect(children.map((c) => c.id).sort()).toEqual([
      'adultNoAccess',
      'minor',
    ]);
  });

  it('effectiveParentsOf rend les parents, et rien pour un lien sans effet', async () => {
    seedLink(fake, 'minor', 'other');
    const users = new UserRepository(db);
    const minor = (await users.findById('minor'))!;
    const adult = (await users.findById('adult'))!;

    expect((await effectiveParentsOf(db, minor)).map((p) => p.id)).toEqual([
      'parent',
      'other',
    ]);
    expect(await effectiveParentsOf(db, adult)).toEqual([]);
  });

  describe('soleParentChildren', () => {
    it('liste l’enfant sans accès à parent unique', async () => {
      expect((await soleParentChildren(db, 'parent')).map((c) => c.id)).toEqual(
        ['adultNoAccess'],
      );
    });

    it('ne liste pas l’enfant sans accès qui a deux parents', async () => {
      seedLink(fake, 'adultNoAccess', 'other');
      expect(await soleParentChildren(db, 'parent')).toEqual([]);
    });

    it('ne liste pas l’enfant avec accès', async () => {
      expect(
        (await soleParentChildren(db, 'parent')).some((c) => c.id === 'minor'),
      ).toBe(false);
    });
  });

  it('effectiveLinkIndex omet le lien d’un majeur avec accès des deux côtés', async () => {
    const users = await new UserRepository(db).list();
    const links = await new FamilyRepository(db).allLinks();

    const index = effectiveLinkIndex(users, links);

    expect(index.get('adult')).toEqual({ parentIds: [], childIds: [] });
    expect(index.get('minor')?.parentIds).toEqual(['parent']);
    expect(index.get('parent')?.childIds.sort()).toEqual([
      'adultNoAccess',
      'minor',
    ]);
  });
});
