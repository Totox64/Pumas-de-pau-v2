import type { ExpenseLineDto } from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { expensePdfModel } from './expense-report-pdf-model';
import {
  PDF_FONT_URLS,
  loadPdfFonts,
  renderExpenseReportPdf,
  traceExpenseReportPdf,
  type PdfTrace,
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

  it('rend une note Club à cinq champs', () => {
    const club = {
      ...MOCKUP_REPORT,
      teamId: null,
      teamName: null,
      place: null,
      match: null,
      purpose: 'Formation arbitre N1',
    };
    const pdf = renderExpenseReportPdf(
      expensePdfModel(club, '2026-11-30'),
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

describe('pagination des notes à plusieurs dizaines de dépenses', () => {
  const long: ExpenseLineDto = {
    type: 'other',
    otherLabel: 'Matériel '.repeat(11).trim(),
    amountCents: 9_999_999,
    comment: 'Commentaire très long '.repeat(10).slice(0, 200),
  };
  const short: ExpenseLineDto = {
    type: 'toll',
    otherLabel: null,
    amountCents: 1240,
    comment: null,
  };
  /** n expenses, long and short ones mixed (rows of varying heights). */
  const trace = (n: number) =>
    traceExpenseReportPdf(
      expensePdfModel(
        {
          ...MOCKUP_REPORT,
          lines: Array.from({ length: n }, (_, i) =>
            i % 3 === 0 ? long : short,
          ),
        },
        '2026-11-30',
      ),
      fonts,
    );
  const textsOf = (t: PdfTrace, page: number) =>
    t.texts.filter((box) => box.page === page).map((box) => box.text);

  /** The rules every exported note follows, whatever its length. */
  function expectPaginated(n: number, pageCount: number, t: PdfTrace): void {
    // Each expense once, in order, never across the bottom of the body.
    expect(t.rows.map((row) => row.text)).toEqual(
      Array.from({ length: n }, (_, i) => String(i + 1)),
    );
    for (const row of t.rows) {
      expect(row.bottom).toBeLessThanOrEqual(t.bodyBottom);
      expect(row.bottom).toBeGreaterThan(row.top);
    }
    const pagesWithRows = new Set(t.rows.map((row) => row.page));
    for (let page = 1; page <= pageCount; page++) {
      const texts = textsOf(t, page);
      // Club band and footer on every page.
      expect(texts).toContain('EXPORTÉE LE 30/11/2026');
      expect(texts).toContain(`Page ${page} / ${pageCount}`);
      // The table header repeats on every page that carries rows.
      expect(texts.includes('N°')).toBe(pagesWithRows.has(page));
    }
    // Totals per type and the amount to refund together, on the last page.
    const totals = t.texts.filter((box) =>
      ['AUTOROUTE', 'HÔTEL', 'TOTAL', 'TOTAL À REMBOURSER'].includes(box.text),
    );
    expect(totals).toHaveLength(4);
    for (const box of totals) {
      expect(box.page).toBe(pageCount);
      expect(box.bottom).toBeLessThanOrEqual(t.bodyBottom);
    }
    // Every text stays above the footer, except the footer itself.
    for (const box of t.texts) {
      if (box.text.startsWith('Page ') || box.text === 'Montants en euros') {
        continue;
      }
      expect(box.bottom).toBeLessThanOrEqual(t.bodyBottom);
    }
  }

  it('50 dépenses : pages numérotées, en-tête répété, aucune dépense coupée, totaux ensemble en dernière page', () => {
    const { pageCount, trace: t } = trace(50);
    expect(pageCount).toBeGreaterThan(2);
    expectPaginated(50, pageCount, t);
  });

  it('les règles tiennent pour d’autres longueurs, totaux avec les dernières dépenses ou seuls sur une nouvelle page', () => {
    const endings = new Set<string>();
    for (const n of [1, 7, 14, 30, 49]) {
      const { pageCount, trace: t } = trace(n);
      expectPaginated(n, pageCount, t);
      endings.add(
        t.rows.some((row) => row.page === pageCount) ? 'with rows' : 'alone',
      );
    }
    expect([...endings].sort()).toEqual(['alone', 'with rows']);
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
