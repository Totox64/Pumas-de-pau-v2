import type {
  ContactDetails,
  EnteredContactDto,
} from '@pumas/shared-contracts';
import { UPDATED_AT } from '../auth/updated-at';

/** The contact columns of a `users` row (DT-070). */
export interface ContactDetailsRow {
  phone: string | null;
  address_street: string | null;
  address_postal_code: string | null;
  address_city: string | null;
  emergency_contact1_name: string | null;
  emergency_contact1_phone: string | null;
  emergency_contact2_name: string | null;
  emergency_contact2_phone: string | null;
}

/**
 * Replaces the whole contact group of one account; bind {@link contactDetailsArgs} then the id.
 * Must end with `WHERE id = ?`: `FamilyRepository.guarded` appends `AND <LINKED>` to it.
 */
export const CONTACT_DETAILS_UPDATE_SQL = `UPDATE users SET phone = ?, address_street = ?, address_postal_code = ?, address_city = ?, emergency_contact1_name = ?, emergency_contact1_phone = ?, emergency_contact2_name = ?, emergency_contact2_phone = ?, ${UPDATED_AT} WHERE id = ?`;

/** The 8 column values, in the order of {@link CONTACT_DETAILS_UPDATE_SQL}. */
export function contactDetailsArgs(details: ContactDetails): (string | null)[] {
  const [first, second] = details.enteredContacts;
  return [
    details.phone,
    details.address?.street ?? null,
    details.address?.postalCode ?? null,
    details.address?.city ?? null,
    first?.name ?? null,
    first?.phone ?? null,
    second?.name ?? null,
    second?.phone ?? null,
  ];
}

function contactOf(
  name: string | null,
  phone: string | null,
): EnteredContactDto[] {
  return name !== null && phone !== null ? [{ name, phone }] : [];
}

/** Contact details of a row; the contacts are packed (contact 2 needs contact 1). */
export function contactDetailsOfRow(row: ContactDetailsRow): ContactDetails {
  const { address_street: street, address_city: city } = row;
  const postalCode = row.address_postal_code;
  return {
    phone: row.phone,
    address:
      street !== null && postalCode !== null && city !== null
        ? { street, postalCode, city }
        : null,
    enteredContacts: [
      ...contactOf(row.emergency_contact1_name, row.emergency_contact1_phone),
      ...contactOf(row.emergency_contact2_name, row.emergency_contact2_phone),
    ],
  };
}

export function contactDetailsStatement(
  db: D1Database,
  userId: string,
  details: ContactDetails,
): D1PreparedStatement {
  return db
    .prepare(CONTACT_DETAILS_UPDATE_SQL)
    .bind(...contactDetailsArgs(details), userId);
}
