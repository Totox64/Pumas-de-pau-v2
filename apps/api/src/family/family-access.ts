import type { AccountDto } from '@pumas/shared-contracts';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import { UserRepository, hasAccess, toAccountDto } from '../auth/users';
import type { UserRecord } from '../auth/users';
import { FamilyRepository } from './family-repository';
import type { ParentLink } from './family-repository';
import { isEffectiveLink } from './family-rules';

async function loadAll(
  users: UserRepository,
  ids: readonly string[],
): Promise<UserRecord[]> {
  const found = await Promise.all(ids.map((id) => users.findById(id)));
  return found.filter((u): u is UserRecord => u !== null);
}

/** Children of `parentId` whose link is effective, most recent first. */
export async function effectiveChildrenOf(
  db: D1Database,
  parentId: string,
  now: Date = new Date(),
): Promise<UserRecord[]> {
  const ids = await new FamilyRepository(db).childIdsOf(parentId);
  const children = await loadAll(new UserRepository(db), ids);
  return children.filter((c) => isEffectiveLink(c, now));
}

/** Parents of `child`, oldest link first; empty when its link has no effect. */
export async function effectiveParentsOf(
  db: D1Database,
  child: UserRecord,
  now: Date = new Date(),
): Promise<UserRecord[]> {
  if (!isEffectiveLink(child, now)) return [];
  const ids = await new FamilyRepository(db).parentIdsOf(child.id);
  return loadAll(new UserRepository(db), ids);
}

/**
 * The child, only when it is linked to `parentId` by an effective link: the
 * single authorization gate of the parent endpoints (DT-006). `null` for an
 * unknown, unlinked or no-longer-effective account, without distinction.
 */
export async function findLinkedChild(
  db: D1Database,
  parentId: string,
  childId: string,
  now: Date = new Date(),
): Promise<UserRecord | null> {
  if (!(await new FamilyRepository(db).isLinked(childId, parentId))) {
    return null;
  }
  const child = await new UserRepository(db).findById(childId);
  return child && isEffectiveLink(child, now) ? child : null;
}

/** Children without access of which `parentId` is the only parent. */
export async function soleParentChildren(
  db: D1Database,
  parentId: string,
  now: Date = new Date(),
): Promise<UserRecord[]> {
  const family = new FamilyRepository(db);
  const children = await effectiveChildrenOf(db, parentId, now);
  const withoutAccess = children.filter((c) => !hasAccess(c));
  const parentCounts = await Promise.all(
    withoutAccess.map((c) => family.parentIdsOf(c.id)),
  );
  return withoutAccess.filter((_, i) => parentCounts[i].length === 1);
}

/**
 * Parents and children of every account, keeping effective links only (the
 * link of an adult with access appears on neither side). Every user has an
 * entry; ids follow the order of `links`.
 */
export function effectiveLinkIndex(
  users: readonly UserRecord[],
  links: readonly ParentLink[],
  now: Date = new Date(),
): Map<string, { parentIds: string[]; childIds: string[] }> {
  const index = new Map(
    users.map((u) => [
      u.id,
      { parentIds: [] as string[], childIds: [] as string[] },
    ]),
  );
  const byId = new Map(users.map((u) => [u.id, u]));
  for (const { childId, parentId } of links) {
    const child = byId.get(childId);
    if (!child || !isEffectiveLink(child, now)) continue;
    index.get(childId)?.parentIds.push(parentId);
    index.get(parentId)?.childIds.push(childId);
  }
  return index;
}

/** Effective parent and child ids of one account (response DTO of the board). */
export async function effectiveFamilyOf(
  db: D1Database,
  userId: string,
  now: Date = new Date(),
): Promise<{ parentIds: string[]; childIds: string[] }> {
  const [users, links] = await Promise.all([
    new UserRepository(db).list(),
    new FamilyRepository(db).allLinks(),
  ]);
  return (
    effectiveLinkIndex(users, links, now).get(userId) ?? {
      parentIds: [],
      childIds: [],
    }
  );
}

/**
 * An account as the board sees it now (accounts page row): reset state and
 * effective family included. `null` when the account does not exist.
 */
export async function loadAccountDto(
  db: D1Database,
  id: string,
  now: Date = new Date(),
): Promise<AccountDto | null> {
  const user = await new UserRepository(db).findById(id);
  if (!user) return null;
  const [reset, family] = await Promise.all([
    new PasswordResetRepository(db).stateFor(id, now.toISOString()),
    effectiveFamilyOf(db, id, now),
  ]);
  return toAccountDto(user, now, reset, family);
}
