import {
  parseContactDetails,
  validBirthDate,
  validEmail,
} from '@pumas/shared-contracts';
import type { UpdateProfileRequest } from '@pumas/shared-contracts';
import { nonEmpty } from '../http/fields';

/**
 * Parses a `PUT /profil` body: trimmed names, plausible birth date, normalised
 * (trimmed, lower-cased) email, optional string `currentPassword`, optional
 * `contactDetails` group (absent = left out of the result). Fields outside
 * that list (roles, licence, teams…) are ignored. Returns `null` when anything
 * is invalid.
 */
export function parseUpdateProfile(body: unknown): UpdateProfileRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const firstName = nonEmpty(b['firstName']);
  const lastName = nonEmpty(b['lastName']);
  const birthDate = validBirthDate(b['birthDate']);
  const email = validEmail(b['email']);
  if (!firstName || !lastName || !birthDate || !email) {
    return null;
  }
  const currentPassword = b['currentPassword'];
  if (currentPassword !== undefined && typeof currentPassword !== 'string') {
    return null;
  }
  const rawContactDetails = b['contactDetails'];
  const contactDetails =
    rawContactDetails === undefined
      ? undefined
      : parseContactDetails(rawContactDetails);
  if (contactDetails === null) return null;
  return {
    firstName,
    lastName,
    birthDate,
    email,
    ...(currentPassword === undefined ? {} : { currentPassword }),
    ...(contactDetails === undefined ? {} : { contactDetails }),
  };
}
