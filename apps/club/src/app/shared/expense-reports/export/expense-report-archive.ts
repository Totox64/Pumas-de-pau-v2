import { zipSync } from 'fflate';
import {
  expenseArchiveBaseName,
  type ExpenseReportDetailDto,
  type ExpenseTicketFormat,
} from '@pumas/shared-contracts';
import { expensePdfModel } from './expense-report-pdf-model';
import { loadPdfFonts, renderExpenseReportPdf } from './expense-report-pdf';

/** A ticket's bytes, in the order of the report's tickets. */
export interface ArchiveTicket {
  readonly format: ExpenseTicketFormat;
  readonly bytes: Uint8Array;
}

type ArchivedReport = Pick<
  ExpenseReportDetailDto,
  'tripDate' | 'teamName' | 'payeeName'
>;

/**
 * Entries of the archive, flat: the note then each ticket in its original
 * format. The base name only holds `[A-Za-z0-9_-]`: no path can appear.
 */
export function expenseArchiveEntries(
  report: ArchivedReport,
  pdf: Uint8Array,
  tickets: readonly ArchiveTicket[],
): Record<string, Uint8Array> {
  const base = expenseArchiveBaseName(report);
  const entries: Record<string, Uint8Array> = { [`${base}_note.pdf`]: pdf };
  tickets.forEach((ticket, i) => {
    entries[`${base}_ticket-${i + 1}.${ticket.format}`] = ticket.bytes;
  });
  return entries;
}

/** The ZIP, stored without compression (photos and PDFs barely shrink). */
export function buildExpenseArchive(
  report: ArchivedReport,
  pdf: Uint8Array,
  tickets: readonly ArchiveTicket[],
): { fileName: string; bytes: Uint8Array } {
  return {
    fileName: `${expenseArchiveBaseName(report)}.zip`,
    bytes: zipSync(expenseArchiveEntries(report, pdf, tickets), { level: 0 }),
  };
}

/**
 * Entry point of the export, loaded on demand: fetches the fonts, renders
 * the note exported on `exportedOn` (club date) and zips it with its tickets.
 */
export async function expenseReportArchive(
  report: ExpenseReportDetailDto,
  tickets: readonly ArchiveTicket[],
  exportedOn: string,
): Promise<{ fileName: string; bytes: Uint8Array }> {
  const fonts = await loadPdfFonts();
  const pdf = renderExpenseReportPdf(
    expensePdfModel(report, exportedOn),
    fonts,
  );
  return buildExpenseArchive(report, pdf.bytes, tickets);
}
