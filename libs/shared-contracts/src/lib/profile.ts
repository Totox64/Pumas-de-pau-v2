import type { Role } from './auth';
import { validEmail } from './auth';
import type { DiplomaValidity } from './diploma-validity';
import type { DiplomaCode } from './officials';

/**
 * Self-service profile contract ("Mon profil"): the signed-in account reads
 * and edits its own data. Authorisation is enforced server side (DT-006).
 */

/** Maximum number of guardian contacts per account. */
export const MAX_GUARDIANS = 2;

const PHONE_PATTERN = /^\+?[0-9 .-]+$/;
const PHONE_MIN_LENGTH = 6;
const PHONE_MAX_LENGTH = 20;

/** Contact of a parent / legal guardian of a minor. */
export interface GuardianDto {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string | null;
  readonly email: string | null;
}

/** Identifier + display name of a referential item (category, team). */
export interface NamedRefDto {
  readonly id: string;
  readonly name: string;
}

/** Diploma as shown (read-only) on the profile. */
export interface ProfileDiplomaDto {
  readonly code: DiplomaCode;
  readonly obtainedAt: string | null;
  readonly validity: DiplomaValidity;
  readonly expiresAt: string | null;
}

/** The signed-in account's own profile. */
export interface ProfileDto {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  /** Completed years, computed at read time. */
  readonly age: number;
  readonly minor: boolean;
  readonly roles: readonly Role[];
  readonly licenceNumber: number | null;
  readonly category: NamedRefDto | null;
  readonly teams: readonly NamedRefDto[];
  readonly diplomas: readonly ProfileDiplomaDto[];
  readonly guardians: readonly GuardianDto[];
}

/** `GET /profil` and `PUT /profil` response. */
export interface ProfileResponse {
  readonly profile: ProfileDto;
}

/** `PUT /profil`: full replacement of the self-editable fields. */
export interface UpdateProfileRequest {
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly email: string;
  /** Required when `email` changes. */
  readonly currentPassword?: string;
  readonly guardians: readonly GuardianDto[];
}

/** `PUT /profil/mot-de-passe` body. */
export interface ChangePasswordRequest {
  readonly currentPassword: string;
  readonly newPassword: string;
}

/** Phone: digits, spaces, dots, dashes, optional leading `+`; 6 to 20 characters. */
export function isValidPhone(value: string): boolean {
  const phone = value.trim();
  return (
    phone.length >= PHONE_MIN_LENGTH &&
    phone.length <= PHONE_MAX_LENGTH &&
    PHONE_PATTERN.test(phone)
  );
}

/** Trims a string; blank or nullish becomes `null`; other types are `undefined` (invalid). */
function trimmedOrNull(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Parses a guardian: names required, blank phone or email become `null`, at
 * least a valid phone or a valid email. Returns the normalised guardian
 * (email lower-cased) or `null`.
 */
export function parseGuardian(value: unknown): GuardianDto | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const firstName = trimmedOrNull(raw['firstName']);
  const lastName = trimmedOrNull(raw['lastName']);
  const phone = trimmedOrNull(raw['phone']);
  const rawEmail = trimmedOrNull(raw['email']);
  if (!firstName || !lastName) return null;
  if (phone === undefined || rawEmail === undefined) return null;
  if (phone !== null && !isValidPhone(phone)) return null;
  const email = rawEmail === null ? null : validEmail(rawEmail);
  if (rawEmail !== null && email === null) return null;
  if (phone === null && email === null) return null;
  return { firstName, lastName, phone, email };
}

/** Parses 0 to {@link MAX_GUARDIANS} guardians; `null` if any is invalid. */
export function parseGuardians(value: unknown): GuardianDto[] | null {
  if (!Array.isArray(value) || value.length > MAX_GUARDIANS) return null;
  const guardians: GuardianDto[] = [];
  for (const item of value) {
    const guardian = parseGuardian(item);
    if (guardian === null) return null;
    guardians.push(guardian);
  }
  return guardians;
}
