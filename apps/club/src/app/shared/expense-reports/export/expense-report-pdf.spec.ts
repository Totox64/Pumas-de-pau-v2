import type { ExpenseLineDto } from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { expensePdfModel } from './expense-report-pdf-model';
import {
  PDF_FONT_URLS,
  loadPdfFonts,
  renderExpenseReportPdf,
} from './expense-report-pdf';
import { MOCKUP_REPORT, diskFonts, fontFileBytes } from './testing';

const fonts = diskFonts();
const head = (bytes: Uint8Array) => String.fromCharCode(...bytes.slice(0, 5));

describe('renderExpenseReportPdf', () => {
  it('rend la note de la maquette sur une page', () => {
    const pdf = renderExpenseReportPdf(
      expensePdfModel(MOCKUP_REPORT, '2026-11-30'),
      fonts,
    );
    expect(head(pdf.bytes)).toBe('%PDF-');
    expect(pdf.pageCount).toBe(1);
  });

  it('50 dépenses à longs commentaires passent sur plusieurs pages', () => {
    const line: ExpenseLineDto = {
      type: 'other',
      otherLabel: 'Matériel '.repeat(11).trim(),
      amountCents: 9_999_999,
      comment: 'Commentaire très long '.repeat(10).slice(0, 200),
    };
    const report = {
      ...MOCKUP_REPORT,
      place: 'Lieu au nom interminable '.repeat(8).slice(0, 200),
      payeeName: 'Personne '.repeat(11).trim(),
      lines: Array.from({ length: 50 }, () => line),
    };
    const pdf = renderExpenseReportPdf(
      expensePdfModel(report, '2026-11-30'),
      fonts,
    );
    expect(head(pdf.bytes)).toBe('%PDF-');
    expect(pdf.pageCount).toBeGreaterThan(1);
  });

  it('accepte « é », « œ », « – » et « € » dans les textes', () => {
    const report = {
      ...MOCKUP_REPORT,
      payeeName: 'Œdipe Cœur-Élégant – 12 €',
      place: 'Bœuf – Saint-Émilion',
    };
    expect(() =>
      renderExpenseReportPdf(expensePdfModel(report, '2026-11-30'), fonts),
    ).not.toThrow();
  });
});

describe('loadPdfFonts', () => {
  it('charge les quatre polices depuis l’application', async () => {
    const fetchFont = vi.fn(async (url: string) => ({
      ok: true,
      arrayBuffer: async () => fontFileBytes(url),
    }));
    const loaded = await loadPdfFonts(fetchFont as unknown as typeof fetch);
    expect(fetchFont.mock.calls.map(([url]) => url).sort()).toEqual(
      Object.values(PDF_FONT_URLS).sort(),
    );
    expect(Object.values(PDF_FONT_URLS)).toEqual([
      '/theme/fonts/archivo/archivo-400-normal.ttf',
      '/theme/fonts/archivo/archivo-600-normal.ttf',
      '/theme/fonts/archivo/archivo-700-normal.ttf',
      '/theme/fonts/archivo-narrow/archivo-narrow-700-normal.ttf',
    ]);
    expect(loaded.bold.byteLength).toBeGreaterThan(0);
  });

  it('une police introuvable fait échouer le chargement', async () => {
    const fetchFont = vi.fn(async () => ({ ok: false }));
    await expect(
      loadPdfFonts(fetchFont as unknown as typeof fetch),
    ).rejects.toThrow();
  });
});
