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
 * contact details; never the emergency contacts.
 */
export function accountsCsv(accounts: readonly AccountDto[]): string {
  const rows = [...accounts]
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, 'fr') ||
        a.firstName.localeCompare(b.firstName, 'fr'),
    )
    .map(accountRow);
  return (
    BOM +
    [HEADER, ...rows]
      .map((cells) => cells.map(csvCell).join(SEPARATOR) + LINE_END)
      .join('')
  );
}

export function accountsCsvFileName(today: string): string {
  return `comptes-${today}.csv`;
}

function accountRow(account: AccountDto): readonly string[] {
  const { phone, address } = account.contactDetails;
  return [
    account.firstName,
    account.lastName,
    formatIsoDate(account.birthDate),
    account.age < MINOR_AGE_THRESHOLD ? 'oui' : 'non',
    phone === null ? '' : formatPhone(phone),
    address?.street ?? '',
    address?.postalCode ?? '',
    address?.city ?? '',
  ];
}
