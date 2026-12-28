import type { ContactDetailsDto } from './contact-details';
import type { HeldDiplomaDto } from './diploma-validity';
import type { DiplomaCode } from './officials';

/**
 * Authentication & authorisation contract shared by the front end
 * (`apps/club`) and the back end (`apps/api`) — DT-013 boundary.
 *
 * Single source of truth for the **cumulative roles** (DF-001 revised): an
 * account carries a **list** of independent roles, **empty allowed**. The
 * unauthenticated visitor (`public`) is not a role: it is the absence of a
 * session. Authorisation is always enforced **server side** (DT-006).
 */

/** The six roles the board can grant: independent and cumulative. */
export const ROLES = [
  'coach',
  'officiel',
  'officiel-admin',
  'bureau-admin',
  'joueur',
  'parent',
] as const;

/** One of the grantable roles. */
export type Role = (typeof ROLES)[number];

/** Type guard: is `value` a role? */
export function isRole(value: unknown): value is Role {
  return (
    typeof value === 'string' && (ROLES as readonly string[]).includes(value)
  );
}

/**
 * True if `roles` contains `required`. **No hierarchy**: a `bureau-admin`
 * without `coach` does not get coach access. Single rule, applied identically
 * by the API middleware and the front-end guard.
 */
export function hasRole(roles: readonly Role[], required: Role): boolean {
  return roles.includes(required);
}

/** Stable error codes for authentication and account management. */
export const AUTH_ERROR_CODES = {
  /** Invalid credentials (unknown email or wrong password). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /** Email already used at registration. */
  EMAIL_ALREADY_USED: 'EMAIL_ALREADY_USED',
  /** No valid session. */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** Valid session but the required role is missing. */
  FORBIDDEN: 'FORBIDDEN',
  /** Invalid request body (missing field / format). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Target account not found. */
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  /** Referenced team not found. */
  NOT_FOUND: 'NOT_FOUND',
  /** Licence number already held by another account. */
  LICENCE_ALREADY_USED: 'LICENCE_ALREADY_USED',
  /** The caller tries to drop their own `bureau-admin` or delete themselves. */
  SELF_DEMOTION_FORBIDDEN: 'SELF_DEMOTION_FORBIDDEN',
  /** The operation would leave zero `bureau-admin` accounts. */
  LAST_ADMIN_FORBIDDEN: 'LAST_ADMIN_FORBIDDEN',
  /** Wrong current password on a profile email change or password change. */
  INVALID_CURRENT_PASSWORD: 'INVALID_CURRENT_PASSWORD',
  /** A minor tries to set a birth date that would make them an adult. */
  MINOR_TO_ADULT_FORBIDDEN: 'MINOR_TO_ADULT_FORBIDDEN',
  /** Password reset link unknown, expired, used or superseded (DF-020). */
  RESET_LINK_INVALID: 'RESET_LINK_INVALID',
  /** Reset link, email change or access removal on an account without access (DF-021). */
  ACCOUNT_WITHOUT_ACCESS: 'ACCOUNT_WITHOUT_ACCESS',
  /** Giving access to a child that already has one (DF-021). */
  ACCESS_ALREADY_GIVEN: 'ACCESS_ALREADY_GIVEN',
  /** Adult birth date at child creation, or linking a parent to an adult. */
  CHILD_MUST_BE_MINOR: 'CHILD_MUST_BE_MINOR',
  /** Editing or deleting a child that is now an adult (without access). */
  CHILD_IS_ADULT: 'CHILD_IS_ADULT',
  /** An eleventh child (`MAX_CHILDREN`). */
  CHILDREN_LIMIT_REACHED: 'CHILDREN_LIMIT_REACHED',
  /** A third parent (`MAX_PARENTS`). */
  PARENTS_LIMIT_REACHED: 'PARENTS_LIMIT_REACHED',
  /** Parent unknown, minor, without access, or the account itself. */
  PARENT_NOT_ELIGIBLE: 'PARENT_NOT_ELIGIBLE',
  /** Unlinking the last parent of an account without access. */
  LAST_PARENT_FORBIDDEN: 'LAST_PARENT_FORBIDDEN',
  /** Deleting the sole parent of an account without access. */
  SOLE_PARENT_FORBIDDEN: 'SOLE_PARENT_FORBIDDEN',
  /** Making an account that has children a minor. */
  HAS_CHILDREN_FORBIDDEN: 'HAS_CHILDREN_FORBIDDEN',
} as const;

/** Minimum password length, enforced at registration and password change. */
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Validates an email: trimmed, non-empty, containing `@`. Returns the trimmed,
 * lower-cased value (emails are stored lower-cased) or `null`.
 */
export function validEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email !== '' && email.includes('@') ? email : null;
}

/** Union of the authentication / account error codes. */
export type AuthErrorCode =
  (typeof AUTH_ERROR_CODES)[keyof typeof AUTH_ERROR_CODES];

/** Current profile (never a hash nor a salt). */
export interface UserDto {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly roles: readonly Role[];
  readonly diplomas: readonly DiplomaCode[];
  /** Parent of at least one effective child holding the `joueur` role. */
  readonly parentOfPlayer: boolean;
  readonly createdAt: string;
}

/** Registration body: identity required (DT-005 revised). */
export interface RegisterRequest {
  readonly email: string;
  readonly password: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
}

/** Login body. */
export interface LoginRequest {
  readonly email: string;
  readonly password: string;
}

/** Authentication response (register / login / me). */
export interface AuthResponse {
  readonly user: UserDto;
}

/** Account as listed on the accounts page (`bureau-admin` only). */
export interface AccountDto {
  readonly id: string;
  /** `null` = account without access (DF-021). */
  readonly email: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  /** Completed years, computed at read time, never stored. */
  readonly age: number;
  readonly licenceNumber: number | null;
  readonly teamIds: readonly string[];
  /** Teams the account plays in (role `joueur`), apart from the coached ones. */
  readonly playedTeamIds: readonly string[];
  readonly roles: readonly Role[];
  readonly diplomas: readonly HeldDiplomaDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Pending password reset request (ISO), `null` when none. */
  readonly passwordResetRequestedAt: string | null;
  /** Expiry (ISO) of the still valid reset link, `null` when none. */
  readonly passwordResetLinkExpiresAt: string | null;
  /** Contact details with the effective emergency contacts (DF-024). */
  readonly contactDetails: ContactDetailsDto;
  /** Parents by effective link, oldest first (empty for an adult with access). */
  readonly parentIds: readonly string[];
  /** Children by effective link (empty when the account is nobody's parent). */
  readonly childIds: readonly string[];
}

/** `PUT /users/:id`: full replacement of the editable fields. */
export interface UpdateAccountRequest {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly licenceNumber: number | null;
  readonly teamIds: readonly string[];
  /** Absent = unchanged; emptied when the roles lack `joueur`. */
  readonly playedTeamIds?: readonly string[];
  readonly roles: readonly Role[];
}

/** `PUT /users/:id/diplomas`: full replacement — the only write path for diplomas. */
export interface UpdateDiplomasRequest {
  readonly diplomas: readonly HeldDiplomaDto[];
}

/** `GET /users` (`bureau-admin` only). */
export interface UsersListResponse {
  readonly accounts: readonly AccountDto[];
}
