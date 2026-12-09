import { hasControlCharacter } from './public-documents';

/** Emergency contact slots per member (DF-024). */
export const MAX_EMERGENCY_CONTACTS = 2;

/** Maximum text lengths of the contact fields (DT-070). */
export const CONTACT_TEXT_MAX = {
  street: 120,
  city: 80,
  contactName: 80,
} as const;

export interface PostalAddressDto {
  street: string;
  postalCode: string;
  city: string;
}

/** Contact typed by the member; the phone is normalized. */
export interface EnteredContactDto {
  name: string;
  phone: string;
}

/** Stored shape and request shape of the contact group. */
export interface ContactDetails {
  phone: string | null;
  address: PostalAddressDto | null;
  enteredContacts: readonly EnteredContactDto[];
}

/** Effective emergency contact; a non-null `parentId` comes from a parent. */
export interface EmergencyContactDto {
  name: string;
  phone: string;
  parentId: string | null;
}

export interface ContactDetailsDto extends ContactDetails {
  emergencyContacts: readonly EmergencyContactDto[];
}

export const EMPTY_CONTACT_DETAILS: ContactDetailsDto = {
  phone: null,
  address: null,
  enteredContacts: [],
  emergencyContacts: [],
};

const FRENCH_PHONE = /^0[1-9]\d{8}$/;
/** +E.164; a French number keeps no trunk 0 after +33. */
const INTERNATIONAL_PHONE = /^\+(?!330)\d{8,15}$/;

/** Phone without spaces, dots and dashes when valid (French or +E.164), else null. */
export function normalizePhone(input: string): string | null {
  const phone = input.replace(/[\s.-]/g, '');
  return FRENCH_PHONE.test(phone) || INTERNATIONAL_PHONE.test(phone)
    ? phone
    : null;
}

/** French numbers grouped by two; others unchanged. */
export function formatPhone(phone: string): string {
  return FRENCH_PHONE.test(phone)
    ? phone.replace(/(\d\d)(?=\d)/g, '$1 ')
    : phone;
}

/** `tel:` link in E.164 form. */
export function phoneHref(phone: string): string {
  return FRENCH_PHONE.test(phone) ? `tel:+33${phone.slice(1)}` : `tel:${phone}`;
}

/** Trimmed 5-digit postal code, or null. */
export function validPostalCode(input: string): string | null {
  const code = input.trim();
  return /^\d{5}$/.test(code) ? code : null;
}

/** Trimmed text; '' when absent; undefined when invalid (type, length, control char). */
function readText(value: unknown, max: number): string | undefined {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (text.length > max || hasControlCharacter(text)) return undefined;
  return text;
}

/** Cap on a typed phone or postal code before normalization. */
const RAW_INPUT_MAX = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePhone(value: unknown): string | null | undefined {
  const text = readText(value, RAW_INPUT_MAX);
  if (text === undefined) return undefined;
  if (text === '') return null;
  return normalizePhone(text) ?? undefined;
}

function parseAddress(value: unknown): PostalAddressDto | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  const street = readText(value['street'], CONTACT_TEXT_MAX.street);
  const postalCode = readText(value['postalCode'], RAW_INPUT_MAX);
  const city = readText(value['city'], CONTACT_TEXT_MAX.city);
  if (street === undefined || postalCode === undefined || city === undefined) {
    return undefined;
  }
  if (!street && !postalCode && !city) return null;
  const code = validPostalCode(postalCode);
  return street && city && code
    ? { street, postalCode: code, city }
    : undefined;
}

function parseEnteredContacts(value: unknown): EnteredContactDto[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_EMERGENCY_CONTACTS) {
    return undefined;
  }
  const contacts: EnteredContactDto[] = [];
  for (const item of value as unknown[]) {
    if (!isRecord(item)) return undefined;
    const name = readText(item['name'], CONTACT_TEXT_MAX.contactName);
    const rawPhone = readText(item['phone'], RAW_INPUT_MAX);
    if (name === undefined || rawPhone === undefined) return undefined;
    if (!name && !rawPhone) continue;
    const phone = normalizePhone(rawPhone);
    if (!name || !phone) return undefined;
    contacts.push({ name, phone });
  }
  return contacts;
}

/** Validates a received contact group (phones as typed); null when invalid. */
export function parseContactDetails(value: unknown): ContactDetails | null {
  if (!isRecord(value)) return null;
  const phone = parsePhone(value['phone']);
  const address = parseAddress(value['address']);
  const enteredContacts = parseEnteredContacts(value['enteredContacts']);
  if (
    phone === undefined ||
    address === undefined ||
    enteredContacts === undefined
  ) {
    return null;
  }
  return { phone, address, enteredContacts };
}
