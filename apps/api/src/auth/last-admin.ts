import type { Context } from 'hono';
import { AUTH_ERROR_CODES, hasRole } from '@pumas/shared-contracts';
import { error } from '../http/responses';
import { hasAccess } from './users';
import type { UserRecord, UserRepository } from './users';

/**
 * Last-admin safeguard: the club keeps at least one `bureau-admin` with
 * access (an account without access cannot administer). `adminsWithAccess`
 * is `UserRepository.countAdminsWithAccess()`.
 */
export function isLastAdminWithAccess(
  user: UserRecord,
  adminsWithAccess: number,
): boolean {
  return (
    hasAccess(user) &&
    hasRole(user.roles, 'bureau-admin') &&
    adminsWithAccess <= 1
  );
}

/**
 * {@link isLastAdminWithAccess}, counting the admins only when `user` is one
 * (check before the write: DT-005 volumes accept a race between two admins).
 */
export async function isLastAdmin(
  users: UserRepository,
  user: UserRecord,
): Promise<boolean> {
  if (!hasAccess(user) || !hasRole(user.roles, 'bureau-admin')) return false;
  return isLastAdminWithAccess(user, await users.countAdminsWithAccess());
}

/** `409 LAST_ADMIN_FORBIDDEN`. */
export function lastAdminForbidden(c: Context): Response {
  return error(
    c,
    409,
    AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN,
    'Le club doit conserver au moins un bureau-admin.',
  );
}
