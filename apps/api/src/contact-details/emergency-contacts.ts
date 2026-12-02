import {
  MAX_EMERGENCY_CONTACTS,
  type ContactDetailsDto,
  type EmergencyContactDto,
  type EnteredContactDto,
} from '@pumas/shared-contracts';
import { UserRepository, type UserRecord } from '../auth/users';
import { FamilyRepository } from '../family/family-repository';
import { isEffectiveLink } from '../family/family-rules';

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
 * Contact details of each account, emergency contacts included. Parents are
 * read only for accounts with an effective link, in a fixed number of
 * queries whatever the number of accounts.
 */
export async function loadContactDetails(
  db: D1Database,
  users: readonly UserRecord[],
  now: Date = new Date(),
): Promise<Map<string, ContactDetailsDto>> {
  const withParents = users.filter((u) => isEffectiveLink(u, now));
  const links = await new FamilyRepository(db).linksOf(
    withParents.map((u) => u.id),
  );
  const parentIds = [...new Set(links.map((l) => l.parentId))];
  const parents = new Map(
    (await new UserRepository(db).findByIds(parentIds)).map((p) => [p.id, p]),
  );
  const parentsOf = new Map<string, UserRecord[]>();
  for (const { childId, parentId } of links) {
    const parent = parents.get(parentId);
    if (parent)
      parentsOf.set(childId, [...(parentsOf.get(childId) ?? []), parent]);
  }
  return new Map(
    users.map((u) => [u.id, toContactDetailsDto(u, parentsOf.get(u.id) ?? [])]),
  );
}
