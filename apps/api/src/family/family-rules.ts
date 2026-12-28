import { isMinorAt } from '@pumas/shared-contracts';
import type { UserRecord } from '../auth/users';

/**
 * A parent link counts (limits, reads, authorization) only while the child is
 * a minor at the club date, or has no access (DF-021, DT-062). Mirrored in SQL
 * by {@link EFFECTIVE_CHILDREN_COUNT_SQL}.
 */
export function isEffectiveLink(
  child: Pick<UserRecord, 'birthDate' | 'email'>,
  now: Date = new Date(),
): boolean {
  return child.email === null || isMinorAt(child.birthDate, now);
}

/**
 * SQL mirror of {@link isEffectiveLink}, on a child row of `users` aliased
 * `c`. Binds `adultBirthDateCutoff(now)` (minor ⇔ `birth_date > cutoff`).
 * `listPayees` numbers this single `?`: adding a placeholder means adapting it.
 */
export const EFFECTIVE_CHILD_SQL = '(c.birth_date > ? OR c.email IS NULL)';

/**
 * SQL mirror of {@link isEffectiveLink}: the number of effective children of
 * a parent, as a scalar subquery. Binds the parent id, then
 * `adultBirthDateCutoff(now)` (minor ⇔ `birth_date > cutoff`).
 */
export const EFFECTIVE_CHILDREN_COUNT_SQL = `(SELECT COUNT(*) FROM user_parents p JOIN users c ON c.id = p.user_id
  WHERE p.parent_id = ? AND ${EFFECTIVE_CHILD_SQL})`;

/**
 * Parents of each child, in link order, resolved against `usersById`: a
 * parent missing from it is skipped, a child without a resolved parent has
 * no entry. The caller keeps only the links it wants counted.
 */
export function parentsByChild<T>(
  links: readonly { readonly childId: string; readonly parentId: string }[],
  usersById: ReadonlyMap<string, T>,
): Map<string, T[]> {
  const parentsOf = new Map<string, T[]>();
  for (const { childId, parentId } of links) {
    const parent = usersById.get(parentId);
    if (parent)
      parentsOf.set(childId, [...(parentsOf.get(childId) ?? []), parent]);
  }
  return parentsOf;
}
