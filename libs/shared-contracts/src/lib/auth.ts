import type { HeldDiplomaDto } from './diploma-validity';
import type { DiplomaCode } from './officials';

/**
 * Authentication & authorisation contract shared by the front end
 * (`apps/web`) and the back end (`apps/api`) — DT-013 boundary.
 *
 * Single source of truth for the **cumulative roles** (DF-001 revised): an
 * account carries a **list** of independent roles, **empty allowed**. The
 * unauthenticated visitor (`public`) is not a role: it is the absence of a
 * session. Authorisation is always enforced **server side** (DT-006).
 */

/** The five roles the board can grant: independent and cumulative. */
export const ROLES = [
  'joueur',
  'coach',
  'officiel',
  'officiel-admin',
  'bureau-admin',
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
  /** Referenced category or team not found. */
  NOT_FOUND: 'NOT_FOUND',
  /** Licence number already held by another account. */
  LICENCE_ALREADY_USED: 'LICENCE_ALREADY_USED',
  /** The caller tries to drop their own `bureau-admin` or delete themselves. */
  SELF_DEMOTION_FORBIDDEN: 'SELF_DEMOTION_FORBIDDEN',
  /** The operation would leave zero `bureau-admin` accounts. */
  LAST_ADMIN_FORBIDDEN: 'LAST_ADMIN_FORBIDDEN',
} as const;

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
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  /** Completed years, computed at read time, never stored. */
  readonly age: number;
  readonly licenceNumber: number | null;
  readonly categoryId: string | null;
  readonly teamIds: readonly string[];
  readonly roles: readonly Role[];
  readonly diplomas: readonly HeldDiplomaDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** `PUT /users/:id`: full replacement of the editable fields. */
export interface UpdateAccountRequest {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly licenceNumber: number | null;
  readonly categoryId: string | null;
  readonly teamIds: readonly string[];
  readonly roles: readonly Role[];
}

/** Account as seen by an `officiel-admin` without `bureau-admin`: scope limited to officials and their diplomas. */
export interface OfficialAccountDto {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly diplomas: readonly HeldDiplomaDto[];
}

/** `PUT /users/:id/diplomas`: full replacement — the only write path for diplomas. */
export interface UpdateDiplomasRequest {
  readonly diplomas: readonly HeldDiplomaDto[];
}

/** `GET /users`, projected for the caller (`bureau-admin`: everything; otherwise the officials). */
export type UsersListResponse =
  | { readonly scope: 'all'; readonly accounts: readonly AccountDto[] }
  | {
      readonly scope: 'officiels';
      readonly accounts: readonly OfficialAccountDto[];
    };
