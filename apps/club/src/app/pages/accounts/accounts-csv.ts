import {
  MINOR_AGE_THRESHOLD,
  formatPhone,
  type AccountDto,
} from '@pumas/shared-contracts';
import { formatIsoDate } from '../../shared/officials/officials-display';

/** Byte order mark: Excel reads the file as UTF-8. */
const BOM = '﻿';
/** Separator Excel expects with French regional settings. */
const SEPARATOR = ';';
const LINE_END = '\r\n';
const HEADER = [
  'Prénom',
  'Nom',
  'Date de naissance',
  'Mineur',
  'Téléphone',
  'Adresse',
  'Code postal',
  'Ville',
] as const;

/** First characters a spreadsheet reads as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;
/** Characters that would otherwise split a cell or a line. */
const NEEDS_QUOTES = /[;"\n\r]/;

/**
 * One CSV cell: a value a spreadsheet would run as a formula is prefixed by
 * `'` (shown as text), then a value holding the separator, a quote or a line
 * break is quoted, its quotes doubled.
 */
export function csvCell(value: string): string {
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Accounts export of the bureau (DF-024), ready for Excel: UTF-8 with BOM,
 * `;` separator, sorted by last name then first name. Identity, minor flag and
 * contact details, the postal code as text; never the emergency contacts.
 */
export function accountsCsv(accounts: readonly AccountDto[]): string {
  const rows = [...accounts]
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, 'fr') ||
        a.firstName.localeCompare(b.firstName, 'fr'),
    )
    .map(accountCells);
  return (
    BOM +
    [HEADER.map(csvCell), ...rows]
      .map((cells) => cells.join(SEPARATOR) + LINE_END)
      .join('')
  );
}

/**
 * Postal code cell: a five-digit code is written as the text formula
 * `="09000"`, otherwise Excel reads it as a number and drops the leading zero
 * (departments 01 to 09). Only digits get there, so the formula runs nothing.
 */
function postalCodeCell(postalCode: string): string {
  return /^\d{5}$/.test(postalCode)
    ? `"=""${postalCode}"""`
    : csvCell(postalCode);
}

export function accountsCsvFileName(today: string): string {
  return `comptes-${today}.csv`;
}

/** The encoded CSV cells of one account. */
function accountCells(account: AccountDto): readonly string[] {
  const { phone, address } = account.contactDetails;
  return [
    csvCell(account.firstName),
    csvCell(account.lastName),
    csvCell(formatIsoDate(account.birthDate)),
    account.age < MINOR_AGE_THRESHOLD ? 'oui' : 'non',
    phone === null ? '' : csvCell(formatPhone(phone)),
    csvCell(address?.street ?? ''),
    address ? postalCodeCell(address.postalCode) : '',
    csvCell(address?.city ?? ''),
  ];
}
