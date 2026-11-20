import { isMinorAt } from '@pumas/shared-contracts';
import type { UserRecord } from '../auth/users';

/**
 * A parent link counts (limits, reads, authorization) only while the child is
 * a minor at the club date, or has no access (DF-021, DT-062). Mirrored in SQL
 * by `birth_date > adultBirthDateCutoff(now) OR email IS NULL`.
 */
export function isEffectiveLink(
  child: Pick<UserRecord, 'birthDate' | 'email'>,
  now: Date = new Date(),
): boolean {
  return child.email === null || isMinorAt(child.birthDate, now);
}
