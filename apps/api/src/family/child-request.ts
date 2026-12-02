import {
  parseContactDetails,
  validBirthDate,
  validEmail,
} from '@pumas/shared-contracts';
import type {
  ChangeChildEmailRequest,
  ChildIdentityRequest,
  GiveChildAccessRequest,
  RemoveChildAccessRequest,
  UpdateChildRequest,
} from '@pumas/shared-contracts';
import { nonEmpty } from '../http/fields';

function fieldsOf(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null
    ? (body as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/**
 * Parses a child identity body: trimmed non-empty names and a plausible
 * birth date. Any other field is ignored (a parent never sets an email,
 * roles or a licence). `null` when anything is invalid.
 */
export function parseChildIdentity(body: unknown): ChildIdentityRequest | null {
  const b = fieldsOf(body);
  if (!b) return null;
  const firstName = nonEmpty(b['firstName']);
  const lastName = nonEmpty(b['lastName']);
  const birthDate = validBirthDate(b['birthDate']);
  if (!firstName || !lastName || !birthDate) return null;
  return { firstName, lastName, birthDate };
}

/**
 * Parses a `PUT /profil/enfants/:id` body: the identity as
 * {@link parseChildIdentity}, plus the optional `contactDetails` group
 * (absent = left out of the result). `null` when anything is invalid, the
 * group included.
 */
export function parseUpdateChild(body: unknown): UpdateChildRequest | null {
  const identity = parseChildIdentity(body);
  if (!identity) return null;
  const rawContactDetails = fieldsOf(body)?.['contactDetails'];
  if (rawContactDetails === undefined) return identity;
  const contactDetails = parseContactDetails(rawContactDetails);
  return contactDetails === null ? null : { ...identity, contactDetails };
}

/**
 * Parses a "give access" body: normalised (trimmed, lower-cased) email, the
 * child's password and the parent's current password as strings. The password
 * length is the route's check. `null` when anything is invalid.
 */
export function parseGiveAccess(body: unknown): GiveChildAccessRequest | null {
  const b = fieldsOf(body);
  if (!b) return null;
  const email = validEmail(b['email']);
  const password = text(b['password']);
  const currentPassword = text(b['currentPassword']);
  if (!email || password === null || currentPassword === null) return null;
  return { email, password, currentPassword };
}

/**
 * Parses a "change email" body: normalised email and the parent's current
 * password. Any other field, a password included, is ignored.
 */
export function parseChangeEmail(
  body: unknown,
): ChangeChildEmailRequest | null {
  const b = fieldsOf(body);
  if (!b) return null;
  const email = validEmail(b['email']);
  const currentPassword = text(b['currentPassword']);
  if (!email || currentPassword === null) return null;
  return { email, currentPassword };
}

/** Parses a "remove access" body: the parent's current password only. */
export function parseRemoveAccess(
  body: unknown,
): RemoveChildAccessRequest | null {
  const currentPassword = text(fieldsOf(body)?.['currentPassword']);
  return currentPassword === null ? null : { currentPassword };
}
