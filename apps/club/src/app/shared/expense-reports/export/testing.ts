import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExpenseReportDetailDto } from '@pumas/shared-contracts';
import { PDF_FONT_URLS, type PdfFonts } from './expense-report-pdf';

/** The mockup's report: paid on 2026-11-28, five expenses, three tickets. */
export const MOCKUP_REPORT: ExpenseReportDetailDto = {
  id: 'r1',
  teamId: 't15',
  teamName: 'U15',
  place: 'Stade municipal, Oloron-Sainte-Marie',
  tripDate: '2026-11-22',
  match: {
    id: 'm1',
    startsAt: '2026-11-22T14:00',
    location: 'Stade municipal, Oloron-Sainte-Marie',
  },
  payeeUserId: 'u1',
  payeeName: 'Laurent Etcheverry',
  createdByName: 'Laurent Etcheverry',
  createdById: 'u1',
  purpose: null,
  createdAt: '2026-11-23T08:00:00.000Z',
  totalCents: 17630,
  state: 'paid',
  paidOn: '2026-11-28',
  paidByName: 'Sophie Bidegain',
  exportedOn: null,
  ticketCount: 3,
  lines: [
    {
      type: 'toll',
      otherLabel: null,
      amountCents: 1240,
      comment: 'Pau – Oloron aller-retour',
    },
    {
      type: 'fuel',
      otherLabel: null,
      amountCents: 3850,
      comment: 'Voiture personnelle',
    },
    {
      type: 'rental',
      otherLabel: null,
      amountCents: 9500,
      comment: 'Minibus 9 places',
    },
    { type: 'fuel', otherLabel: null, amountCents: 2230, comment: null },
    {
      type: 'other',
      otherLabel: 'Goûter',
      amountCents: 810,
      comment: 'Goûter des joueurs',
    },
  ],
  tickets: [
    { id: 'k1', fileName: 'IMG_2041.jpg', format: 'jpg', sizeBytes: 3 },
    { id: 'k2', fileName: 'peage.pdf', format: 'pdf', sizeBytes: 3 },
    { id: 'k3', fileName: 'IMG_2042.jpeg', format: 'jpg', sizeBytes: 3 },
  ],
};

/** A Club report (no team, no match, no place), dated 2026-12-05. */
export const CLUB_REPORT: ExpenseReportDetailDto = {
  ...MOCKUP_REPORT,
  teamId: null,
  teamName: null,
  place: null,
  match: null,
  purpose: 'Formation arbitre N1',
  tripDate: '2026-12-05',
};

const REPO_ROOT = join(__dirname, '../../../../../../..');

/** Bytes of a font served at `url`, read from `libs/theme/assets`. */
export function fontFileBytes(url: string): ArrayBuffer {
  const file = readFileSync(join(REPO_ROOT, 'libs/theme/assets', url));
  return file.buffer.slice(
    file.byteOffset,
    file.byteOffset + file.byteLength,
  ) as ArrayBuffer;
}

/** The PDF fonts, read from disk. */
export function diskFonts(): PdfFonts {
  return {
    regular: fontFileBytes(PDF_FONT_URLS.regular),
    semiBold: fontFileBytes(PDF_FONT_URLS.semiBold),
    bold: fontFileBytes(PDF_FONT_URLS.bold),
    narrowBold: fontFileBytes(PDF_FONT_URLS.narrowBold),
  };
}
