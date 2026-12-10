import {
  MINOR_AGE_THRESHOLD,
  formatPhone,
  type AccountDto,
} from '@pumas/shared-contracts';
import { formatIsoDate } from '../../shared/officials/officials-display';
import {
  XLSX_MIME_TYPE,
  xlsxWorkbook,
} from '../../shared/spreadsheet/xlsx-workbook';

const SHEET_NAME = 'Comptes';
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

/**
 * Accounts export of the bureau (DF-024): an Excel workbook sorted by last
 * name then first name, with identity, minor flag and contact details, every
 * cell a text (the postal code keeps its leading zero); never the emergency
 * contacts. Loaded on click only (DT-070): import it dynamically.
 */
export function accountsXlsx(
  accounts: readonly AccountDto[],
  today: string,
): { fileName: string; blob: Blob } {
  const rows = [...accounts]
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, 'fr') ||
        a.firstName.localeCompare(b.firstName, 'fr'),
    )
    .map(accountCells);
  const bytes = xlsxWorkbook({ name: SHEET_NAME, rows: [HEADER, ...rows] });
  return {
    fileName: `comptes-${today}.xlsx`,
    blob: new Blob([bytes as BlobPart], { type: XLSX_MIME_TYPE }),
  };
}

function accountCells(account: AccountDto): readonly string[] {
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
