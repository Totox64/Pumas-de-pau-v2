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
 * SQL mirror of {@link isEffectiveLink}: the number of effective children of
 * a parent, as a scalar subquery. Binds the parent id, then
 * `adultBirthDateCutoff(now)` (minor ⇔ `birth_date > cutoff`).
 */
export const EFFECTIVE_CHILDREN_COUNT_SQL = `(SELECT COUNT(*) FROM user_parents p JOIN users c ON c.id = p.user_id
  WHERE p.parent_id = ? AND (c.birth_date > ? OR c.email IS NULL))`;
