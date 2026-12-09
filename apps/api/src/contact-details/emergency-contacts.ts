import {
  MAX_EMERGENCY_CONTACTS,
  type ContactDetailsDto,
  type EmergencyContactDto,
  type EnteredContactDto,
} from '@pumas/shared-contracts';
import { UserRepository, type UserRecord } from '../auth/users';
import { FamilyRepository, type ParentLink } from '../family/family-repository';
import { isEffectiveLink, parentsByChild } from '../family/family-rules';

/**
 * Effective emergency contacts (DF-024): the typed contacts first, then the
 * parents with a phone, up to `MAX_EMERGENCY_CONTACTS`. `parents` are already
 * effective and in link order.
 */
export function emergencyContactsOf(
  entered: readonly EnteredContactDto[],
  parents: readonly UserRecord[],
): EmergencyContactDto[] {
  const contacts: EmergencyContactDto[] = entered.map((c) => ({
    name: c.name,
    phone: c.phone,
    parentId: null,
  }));
  for (const parent of parents) {
    const phone = parent.contactDetails.phone;
    if (phone !== null) {
      contacts.push({
        name: `${parent.firstName} ${parent.lastName}`,
        phone,
        parentId: parent.id,
      });
    }
  }
  return contacts.slice(0, MAX_EMERGENCY_CONTACTS);
}

export function toContactDetailsDto(
  user: UserRecord,
  parents: readonly UserRecord[],
): ContactDetailsDto {
  const { phone, address, enteredContacts } = user.contactDetails;
  return {
    phone,
    address,
    enteredContacts,
    emergencyContacts: emergencyContactsOf(enteredContacts, parents),
  };
}

/**
 * Contact details of each account, emergency contacts included: only the
 * links whose child is one of `users` with an effective link count, their
 * parents resolved against `usersById` in link order.
 */
export function contactDetailsOf(
  users: readonly UserRecord[],
  links: readonly ParentLink[],
  usersById: ReadonlyMap<string, UserRecord>,
  now: Date,
): Map<string, ContactDetailsDto> {
  const withParents = new Set(
    users.filter((u) => isEffectiveLink(u, now)).map((u) => u.id),
  );
  const parentsOf = parentsByChild(
    links.filter((l) => withParents.has(l.childId)),
    usersById,
  );
  return new Map(
    users.map((u) => [u.id, toContactDetailsDto(u, parentsOf.get(u.id) ?? [])]),
  );
}

/**
 * Effective parents of each of `users` (child id → parents, in link order),
 * read in a fixed number of queries whatever the number of accounts, only for
 * accounts with an effective link. A child without a parent has no entry.
 */
export async function loadEffectiveParents(
  db: D1Database,
  users: readonly UserRecord[],
  now: Date = new Date(),
): Promise<Map<string, UserRecord[]>> {
  const withParents = users.filter((u) => isEffectiveLink(u, now));
  const links = await new FamilyRepository(db).linksOf(
    withParents.map((u) => u.id),
  );
  const parentIds = [...new Set(links.map((l) => l.parentId))];
  const parents = new Map(
    (await new UserRepository(db).findByIds(parentIds)).map((p) => [p.id, p]),
  );
  return parentsByChild(links, parents);
}

/** {@link contactDetailsOf} with the effective parents of {@link loadEffectiveParents}. */
export async function loadContactDetails(
  db: D1Database,
  users: readonly UserRecord[],
  now: Date = new Date(),
): Promise<Map<string, ContactDetailsDto>> {
  const parentsOf = await loadEffectiveParents(db, users, now);
  return new Map(
    users.map((u) => [u.id, toContactDetailsDto(u, parentsOf.get(u.id) ?? [])]),
  );
}
