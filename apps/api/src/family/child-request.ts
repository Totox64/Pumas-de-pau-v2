import { validBirthDate } from '@pumas/shared-contracts';
import type { ChildIdentityRequest } from '@pumas/shared-contracts';
import { nonEmpty } from '../http/fields';

/**
 * Parses a child identity body: trimmed non-empty names and a plausible
 * birth date. Any other field is ignored (a parent never sets an email,
 * roles or a licence). `null` when anything is invalid.
 */
export function parseChildIdentity(body: unknown): ChildIdentityRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const firstName = nonEmpty(b['firstName']);
  const lastName = nonEmpty(b['lastName']);
  const birthDate = validBirthDate(b['birthDate']);
  if (!firstName || !lastName || !birthDate) return null;
  return { firstName, lastName, birthDate };
}
