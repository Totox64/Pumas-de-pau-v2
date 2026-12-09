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
 * Effective parents of each of `users` (child id → parents, in link order):
 * only the links whose child is one of `users` with an effective link count,
 * their parents resolved against `usersById`. A child without a parent has no
 * entry.
 */
export function effectiveParentsOf(
  users: readonly UserRecord[],
  links: readonly ParentLink[],
  usersById: ReadonlyMap<string, UserRecord>,
  now: Date,
): Map<string, UserRecord[]> {
  const withParents = new Set(
    users.filter((u) => isEffectiveLink(u, now)).map((u) => u.id),
  );
  return parentsByChild(
    links.filter((l) => withParents.has(l.childId)),
    usersById,
  );
}

/**
 * Contact details of each account, emergency contacts included, with the
 * parents of {@link effectiveParentsOf}.
 */
export function contactDetailsByUser(
  users: readonly UserRecord[],
  links: readonly ParentLink[],
  usersById: ReadonlyMap<string, UserRecord>,
  now: Date,
): Map<string, ContactDetailsDto> {
  return withContactDetails(
    users,
    effectiveParentsOf(users, links, usersById, now),
  );
}

/**
 * {@link effectiveParentsOf} read in a fixed number of queries whatever the
 * number of accounts: the links of the accounts with an effective link only,
 * then their parents.
 */
export async function loadEffectiveParents(
  db: D1Database,
  users: readonly UserRecord[],
  now: Date = new Date(),
): Promise<Map<string, UserRecord[]>> {
  const links = await new FamilyRepository(db).linksOf(
    users.filter((u) => isEffectiveLink(u, now)).map((u) => u.id),
  );
  const parentIds = [...new Set(links.map((l) => l.parentId))];
  const parents = await new UserRepository(db).findByIds(parentIds);
  return effectiveParentsOf(
    users,
    links,
    new Map(parents.map((p) => [p.id, p])),
    now,
  );
}

/**
 * Contact details of each of `users`, emergency contacts included, their
 * effective parents read by {@link loadEffectiveParents}.
 */
export async function loadContactDetails(
  db: D1Database,
  users: readonly UserRecord[],
  now: Date = new Date(),
): Promise<Map<string, ContactDetailsDto>> {
  return withContactDetails(users, await loadEffectiveParents(db, users, now));
}

function withContactDetails(
  users: readonly UserRecord[],
  parentsOf: ReadonlyMap<string, readonly UserRecord[]>,
): Map<string, ContactDetailsDto> {
  return new Map(
    users.map((u) => [u.id, toContactDetailsDto(u, parentsOf.get(u.id) ?? [])]),
  );
}
