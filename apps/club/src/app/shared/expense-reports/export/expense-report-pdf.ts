import { jsPDF } from 'jspdf';
import type { ExpensePdfModel } from './expense-report-pdf-model';

/** The Archivo TTF files embedded in the PDF (jsPDF only embeds TTF). */
export interface PdfFonts {
  readonly regular: ArrayBuffer;
  readonly semiBold: ArrayBuffer;
  readonly bold: ArrayBuffer;
  readonly narrowBold: ArrayBuffer;
}

/** Served by the app itself (`libs/theme/assets`): no third-party request. */
export const PDF_FONT_URLS: Readonly<Record<keyof PdfFonts, string>> = {
  regular: '/theme/fonts/archivo/archivo-400-normal.ttf',
  semiBold: '/theme/fonts/archivo/archivo-600-normal.ttf',
  bold: '/theme/fonts/archivo/archivo-700-normal.ttf',
  narrowBold: '/theme/fonts/archivo-narrow/archivo-narrow-700-normal.ttf',
};

const FONT_KEYS = Object.keys(PDF_FONT_URLS) as (keyof PdfFonts)[];

/** Fetches the four fonts; rejects when one of them cannot be read. */
export async function loadPdfFonts(
  fetchFont: typeof fetch = fetch,
): Promise<PdfFonts> {
  const load = async (key: keyof PdfFonts): Promise<ArrayBuffer> => {
    const response = await fetchFont(PDF_FONT_URLS[key]);
    if (!response.ok) throw new Error(`Font ${key} unavailable`);
    return response.arrayBuffer();
  };
  const [regular, semiBold, bold, narrowBold] = await Promise.all([
    load('regular'),
    load('semiBold'),
    load('bold'),
    load('narrowBold'),
  ]);
  return { regular, semiBold, bold, narrowBold };
}

// Charter colours of the printed note (black and gold on white). They live
// here, not in a stylesheet: the PDF is drawn outside the DOM.
const COLORS = {
  black: '#0e0e0e',
  gold: '#c5b358',
  goldText: '#8f7f2f',
  goldLine: '#e6ddba',
  goldPale: '#faf6e8',
  ink: '#1a1a1a',
  grey: '#4a4a4a',
  rule: '#e2e0da',
  headFill: '#f2f1ee',
  white: '#ffffff',
  paid: '#2f7d4f',
  unpaid: '#c07a1e',
} as const;

// The mockup's page is 720 px wide for an A4 page of 210 mm: every length
// below is a mockup pixel converted to millimetres.
const PX = 210 / 720;
const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN_X = 48 * PX;
const MARGIN_Y = 44 * PX;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN_X;
const SECTION_GAP = 26 * PX;
const LINE_HEIGHT = 1.25;
const CAP_HEIGHT = 0.686;
const PT_PER_MM = 72 / 25.4;

interface TextStyle {
  readonly font: keyof PdfFonts;
  /** Font size in mockup pixels. */
  readonly px: number;
  readonly color: string;
  /** Letter spacing, in em. */
  readonly tracking?: number;
  readonly upper?: boolean;
}

const LABEL: TextStyle = {
  font: 'narrowBold',
  px: 11.5,
  color: COLORS.grey,
  tracking: 0.12,
  upper: true,
};
const COLUMN_HEAD: TextStyle = { ...LABEL, px: 10.5, tracking: 0.06 };
const CELL: TextStyle = { font: 'regular', px: 13, color: COLORS.ink };

// Expenses table: N°, type, comment (1fr / 1.6fr of the rest), amount.
const N_WIDTH = 28 * PX;
const AMOUNT_WIDTH = 96 * PX;
const TYPE_WIDTH = (CONTENT_WIDTH - N_WIDTH - AMOUNT_WIDTH) / 2.6;
const COMMENT_WIDTH = TYPE_WIDTH * 1.6;
const CELL_PAD_X = 8 * PX;
const HEAD_PAD_Y = 8 * PX;
const ROW_PAD_Y = 7 * PX;

/** Draws text in mockup units onto a jsPDF document (millimetres). */
class Painter {
  /** Every line of text drawn, in order. */
  readonly texts: PdfTracedBox[] = [];

  constructor(readonly doc: jsPDF) {}

  page(): number {
    return this.doc.getCurrentPageInfo().pageNumber;
  }

  lineHeight(style: TextStyle): number {
    return style.px * PX * LINE_HEIGHT;
  }

  width(text: string, style: TextStyle): number {
    const shown = this.use(style, text);
    return this.doc.getTextWidth(shown) + this.charSpace(style) * shown.length;
  }

  /** Lines of `text` wrapped to `maxWidth`. */
  wrap(text: string, style: TextStyle, maxWidth: number): string[] {
    const shown = this.use(style, text);
    return shown === '' ? [] : this.doc.splitTextToSize(shown, maxWidth);
  }

  /** Lines drawn from `top`; returns their height. */
  lines(
    lines: readonly string[],
    style: TextStyle,
    x: number,
    top: number,
    align: 'left' | 'right' = 'left',
  ): number {
    const height = this.lineHeight(style);
    lines.forEach((line, i) =>
      this.line(line, style, x, top + i * height, align),
    );
    return lines.length * height;
  }

  /** One line whose box starts at `top`; `x` is its right edge for `right`. */
  line(
    text: string,
    style: TextStyle,
    x: number,
    top: number,
    align: 'left' | 'right' = 'left',
  ): void {
    const shown = this.use(style, text);
    const left = align === 'right' ? x - this.width(text, style) : x;
    const size = style.px * PX;
    const baseline = top + (this.lineHeight(style) + CAP_HEIGHT * size) / 2;
    this.doc.setTextColor(style.color);
    this.doc.text(shown, left, baseline, { charSpace: this.charSpace(style) });
    this.texts.push({
      page: this.page(),
      text: shown,
      top,
      bottom: top + this.lineHeight(style),
    });
  }

  fill(x: number, y: number, w: number, h: number, color: string): void {
    this.doc.setFillColor(color);
    this.doc.rect(x, y, w, h, 'F');
  }

  rule(x: number, y: number, w: number, color: string, weight = PX): void {
    this.fill(x, y, w, weight, color);
  }

  frame(x: number, y: number, w: number, h: number, color: string): void {
    this.doc.setDrawColor(color);
    this.doc.setLineWidth(PX);
    this.doc.rect(x, y, w, h, 'S');
  }

  /** Selects the style's font and returns the text as drawn. */
  private use(style: TextStyle, text: string): string {
    this.doc.setFont(style.font, 'normal');
    this.doc.setFontSize(style.px * PX * PT_PER_MM);
    // Archivo has no narrow no-break space (French number grouping).
    const shown = text.replace(/\u202f/g, '\u00a0');
    return style.upper ? shown.toLocaleUpperCase('fr-FR') : shown;
  }

  private charSpace(style: TextStyle): number {
    return (style.tracking ?? 0) * style.px * PX;
  }
}

/**
 * The exported note on A4 portrait pages, after the mockup's `#s9`: club
 * band, title and state, the six fields, the expenses (continued on the next
 * pages under a repeated header row, never cutting a line), then the totals
 * per type and the amount to refund, together on the last page. Every page
 * carries the club band and its "Page n / N" footer.
 */
export function renderExpenseReportPdf(
  model: ExpensePdfModel,
  fonts: PdfFonts,
): { bytes: Uint8Array; pageCount: number } {
  const { bytes, pageCount } = traceExpenseReportPdf(model, fonts);
  return { bytes, pageCount };
}

/** A line of text or an expense row, on its page (millimetres from the top). */
export interface PdfTracedBox {
  readonly page: number;
  readonly text: string;
  readonly top: number;
  readonly bottom: number;
}

/** Where things landed: lets the specs check the pagination rules. */
export interface PdfTrace {
  /** Lowest point the content may reach, above the footer. */
  readonly bodyBottom: number;
  readonly texts: readonly PdfTracedBox[];
  /** Expense rows; `text` is the row number. */
  readonly rows: readonly PdfTracedBox[];
}

/** {@link renderExpenseReportPdf}, with the trace of its layout. */
export function traceExpenseReportPdf(
  model: ExpensePdfModel,
  fonts: PdfFonts,
): { bytes: Uint8Array; pageCount: number; trace: PdfTrace } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  for (const key of FONT_KEYS) {
    doc.addFileToVFS(`${key}.ttf`, binaryString(fonts[key]));
    doc.addFont(`${key}.ttf`, key, 'normal');
  }
  const paint = new Painter(doc);
  const bodyBottom = PAGE_HEIGHT - MARGIN_Y - footerHeight(paint) - SECTION_GAP;

  let y = drawBand(paint, model);
  y = drawTitle(paint, model, y) + SECTION_GAP;
  y = drawFields(paint, model, y) + SECTION_GAP;

  const newPage = (): number => {
    doc.addPage();
    return drawBand(paint, model);
  };

  // Expenses, page after page.
  const rows = model.rows.map((row) => expenseRowLayout(paint, row));
  const headHeight = 2 * HEAD_PAD_Y + paint.lineHeight(COLUMN_HEAD) + PX;
  const tracedRows: PdfTracedBox[] = [];
  let index = 0;
  while (index < rows.length) {
    if (y + headHeight + rows[index].height > bodyBottom) y = newPage();
    const tableTop = y;
    y = drawExpensesHead(paint, y);
    // At least one line per page, so the loop always moves on.
    do {
      const top = y;
      y = drawExpenseRow(paint, rows[index], y, index === rows.length - 1);
      tracedRows.push({
        page: paint.page(),
        text: rows[index].n,
        top,
        bottom: y,
      });
      index++;
    } while (index < rows.length && y + rows[index].height <= bodyBottom);
    paint.frame(MARGIN_X, tableTop, CONTENT_WIDTH, y - tableTop, COLORS.rule);
  }
  y += SECTION_GAP;

  // Totals per type and the amount to refund stay together.
  if (y + totalsHeight(paint) > bodyBottom) y = newPage();
  drawTotals(paint, model, y);

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    drawFooter(paint, page, pageCount);
  }
  return {
    bytes: new Uint8Array(doc.output('arraybuffer')),
    pageCount,
    trace: { bodyBottom, texts: paint.texts, rows: tracedRows },
  };
}

function binaryString(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return text;
}

/** Club band and gold rule; returns where the page content starts. */
function drawBand(paint: Painter, model: ExpensePdfModel): number {
  const badge: TextStyle = {
    font: 'narrowBold',
    px: 15,
    color: COLORS.gold,
    tracking: 0.1,
    upper: true,
  };
  const club: TextStyle = { font: 'semiBold', px: 14, color: COLORS.ink };
  const padX = 12 * PX;
  const padY = 8 * PX;
  const badgeWidth = paint.width('Pumas', badge) + 2 * padX;
  const badgeHeight = paint.lineHeight(badge) + 2 * padY;
  paint.doc.setFillColor(COLORS.black);
  paint.doc.roundedRect(
    MARGIN_X,
    MARGIN_Y,
    badgeWidth,
    badgeHeight,
    2 * PX,
    2 * PX,
    'F',
  );
  paint.line('Pumas', badge, MARGIN_X + padX, MARGIN_Y + padY);
  const middle = MARGIN_Y + badgeHeight / 2;
  paint.line(
    'Pumas de Pau · Baseball et softball',
    club,
    MARGIN_X + badgeWidth + 12 * PX,
    middle - paint.lineHeight(club) / 2,
  );
  paint.line(
    `Exportée le ${model.exportedOn}`,
    LABEL,
    MARGIN_X + CONTENT_WIDTH,
    middle - paint.lineHeight(LABEL) / 2,
    'right',
  );
  const ruleTop = MARGIN_Y + badgeHeight + 14 * PX;
  paint.rule(MARGIN_X, ruleTop, CONTENT_WIDTH, COLORS.gold, 2 * PX);
  return ruleTop + 2 * PX + SECTION_GAP;
}

/** Kicker, title, date and the state pill; returns the bottom. */
function drawTitle(
  paint: Painter,
  model: ExpensePdfModel,
  top: number,
): number {
  const kicker: TextStyle = {
    font: 'narrowBold',
    px: 12,
    color: COLORS.goldText,
    tracking: 0.14,
    upper: true,
  };
  const title: TextStyle = {
    font: 'bold',
    px: 26,
    color: COLORS.ink,
    tracking: -0.02,
  };
  const date: TextStyle = { font: 'regular', px: 14, color: COLORS.grey };
  const pill: TextStyle = {
    font: 'narrowBold',
    px: 11,
    color: model.paid ? COLORS.white : COLORS.ink,
    tracking: 0.06,
    upper: true,
  };
  const icon = 14 * PX;
  const pillWidth =
    18 * PX + icon + 4 * PX + paint.width(model.stateLabel, pill);
  const pillHeight = 30 * PX;
  const textWidth = CONTENT_WIDTH - pillWidth - 16 * PX;

  paint.line('Note de frais', kicker, MARGIN_X, top);
  let y = top + paint.lineHeight(kicker) + 4 * PX;
  y += paint.lines(
    paint.wrap(model.title, title, textWidth),
    title,
    MARGIN_X,
    y,
  );
  y += 4 * PX;
  y += paint.lines([model.date], date, MARGIN_X, y);

  const pillLeft = MARGIN_X + CONTENT_WIDTH - pillWidth;
  const pillTop = y - pillHeight;
  paint.doc.setFillColor(model.paid ? COLORS.paid : COLORS.unpaid);
  paint.doc.roundedRect(
    pillLeft,
    pillTop,
    pillWidth,
    pillHeight,
    pillHeight / 2,
    pillHeight / 2,
    'F',
  );
  const iconLeft = pillLeft + 9 * PX;
  const iconTop = pillTop + (pillHeight - icon) / 2;
  drawStateIcon(paint, model.paid, iconLeft, iconTop, icon, pill.color);
  paint.line(
    model.stateLabel,
    pill,
    iconLeft + icon + 4 * PX,
    pillTop + (pillHeight - paint.lineHeight(pill)) / 2,
  );
  return y;
}

/** A check mark (paid) or a clock face (unpaid), stroked in a `size` box. */
function drawStateIcon(
  paint: Painter,
  paid: boolean,
  left: number,
  top: number,
  size: number,
  color: string,
): void {
  const { doc } = paint;
  const unit = size / 24;
  const at = (x: number, y: number): [number, number] => [
    left + x * unit,
    top + y * unit,
  ];
  doc.setDrawColor(color);
  doc.setLineCap('round');
  doc.setLineJoin('round');
  if (paid) {
    doc.setLineWidth(2.6 * unit);
    doc.line(...at(4.5, 12.5), ...at(9.5, 17.5));
    doc.line(...at(9.5, 17.5), ...at(19.5, 7));
  } else {
    doc.setLineWidth(2 * unit);
    doc.circle(...at(12, 12), 9 * unit, 'S');
    doc.line(...at(12, 7), ...at(12, 12.5));
    doc.line(...at(12, 12.5), ...at(15.5, 14.5));
  }
  doc.setLineCap('butt');
  doc.setLineJoin('miter');
}

/** The six fields, two per row; returns the bottom. */
function drawFields(
  paint: Painter,
  model: ExpensePdfModel,
  top: number,
): number {
  const columnGap = 32 * PX;
  const columnWidth = (CONTENT_WIDTH - columnGap) / 2;
  let y = top;
  for (let i = 0; i < model.fields.length; i += 2) {
    const heights = model.fields.slice(i, i + 2).map((field, column) => {
      const value: TextStyle = {
        font: i + column === 0 ? 'semiBold' : 'regular',
        px: 14,
        color: COLORS.ink,
      };
      const x = MARGIN_X + column * (columnWidth + columnGap);
      paint.line(field.label, LABEL, x, y);
      const valueTop = y + paint.lineHeight(LABEL) + 2 * PX;
      const lines = paint.wrap(field.value, value, columnWidth);
      return valueTop - y + paint.lines(lines, value, x, valueTop);
    });
    y += Math.max(...heights) + 12 * PX;
  }
  return y - 12 * PX;
}

interface ExpenseRowLayout {
  readonly n: string;
  readonly type: string[];
  readonly comment: string[];
  readonly amount: string;
  readonly height: number;
}

const TYPE_CELL: TextStyle = { ...CELL, font: 'semiBold' };
const MUTED_CELL: TextStyle = { ...CELL, color: COLORS.grey };

function expenseRowLayout(
  paint: Painter,
  row: ExpensePdfModel['rows'][number],
): ExpenseRowLayout {
  const type = paint.wrap(row.type, TYPE_CELL, TYPE_WIDTH - 2 * CELL_PAD_X);
  const comment = paint.wrap(
    row.comment,
    MUTED_CELL,
    COMMENT_WIDTH - 2 * CELL_PAD_X,
  );
  const lineCount = Math.max(1, type.length, comment.length);
  return {
    n: row.n,
    type,
    comment,
    amount: row.amount,
    height: lineCount * paint.lineHeight(CELL) + 2 * ROW_PAD_Y,
  };
}

/** Header row of the expenses table; returns its bottom. */
function drawExpensesHead(paint: Painter, top: number): number {
  const height = 2 * HEAD_PAD_Y + paint.lineHeight(COLUMN_HEAD);
  paint.fill(MARGIN_X, top, CONTENT_WIDTH, height, COLORS.headFill);
  const textTop = top + HEAD_PAD_Y;
  let x = MARGIN_X + CELL_PAD_X;
  paint.line('N°', COLUMN_HEAD, x, textTop);
  x = MARGIN_X + N_WIDTH + CELL_PAD_X;
  paint.line('Type', COLUMN_HEAD, x, textTop);
  x += TYPE_WIDTH;
  paint.line('Commentaire', COLUMN_HEAD, x, textTop);
  paint.line(
    'Montant',
    COLUMN_HEAD,
    MARGIN_X + CONTENT_WIDTH - CELL_PAD_X,
    textTop,
    'right',
  );
  paint.rule(MARGIN_X, top + height, CONTENT_WIDTH, COLORS.rule);
  return top + height + PX;
}

/** One expense; returns its bottom. */
function drawExpenseRow(
  paint: Painter,
  row: ExpenseRowLayout,
  top: number,
  last: boolean,
): number {
  const textTop = top + ROW_PAD_Y;
  paint.line(row.n, MUTED_CELL, MARGIN_X + CELL_PAD_X, textTop);
  const typeLeft = MARGIN_X + N_WIDTH + CELL_PAD_X;
  paint.lines(row.type, TYPE_CELL, typeLeft, textTop);
  paint.lines(row.comment, MUTED_CELL, typeLeft + TYPE_WIDTH, textTop);
  paint.line(
    row.amount,
    CELL,
    MARGIN_X + CONTENT_WIDTH - CELL_PAD_X,
    textTop,
    'right',
  );
  const bottom = top + row.height;
  if (!last) paint.rule(MARGIN_X, bottom - PX, CONTENT_WIDTH, COLORS.headFill);
  return bottom;
}

const TOTALS_HEAD_PAD_Y = 8 * PX;
const TOTALS_ROW_PAD_Y = 9 * PX;
const TOTAL_CELL: TextStyle = { font: 'bold', px: 13, color: COLORS.ink };
const GRAND_TOTAL_CELL: TextStyle = { ...TOTAL_CELL, px: 14 };
const TOTAL_LABEL: TextStyle = {
  font: 'bold',
  px: 26,
  color: COLORS.ink,
  tracking: -0.02,
};

function totalsHeight(paint: Painter): number {
  return (
    2 * TOTALS_HEAD_PAD_Y +
    paint.lineHeight(COLUMN_HEAD) +
    PX +
    2 * TOTALS_ROW_PAD_Y +
    paint.lineHeight(GRAND_TOTAL_CELL) +
    SECTION_GAP +
    paint.lineHeight(TOTAL_LABEL)
  );
}

/** "Totaux par type" on pale gold, then "Total à rembourser". */
function drawTotals(paint: Painter, model: ExpensePdfModel, top: number): void {
  const columns = [
    ...model.totals,
    { label: 'Total', value: model.grandTotal },
  ];
  const columnWidth = CONTENT_WIDTH / columns.length;
  const headHeight = 2 * TOTALS_HEAD_PAD_Y + paint.lineHeight(COLUMN_HEAD);
  const rowHeight = 2 * TOTALS_ROW_PAD_Y + paint.lineHeight(GRAND_TOTAL_CELL);
  paint.fill(MARGIN_X, top, CONTENT_WIDTH, headHeight, COLORS.goldPale);
  paint.rule(MARGIN_X, top + headHeight, CONTENT_WIDTH, COLORS.goldLine);
  const rowTop = top + headHeight + PX;
  columns.forEach((column, i) => {
    const grand = i === columns.length - 1;
    const right = MARGIN_X + (i + 1) * columnWidth - CELL_PAD_X;
    const width = columnWidth - 2 * CELL_PAD_X;
    const head = grand ? { ...COLUMN_HEAD, color: COLORS.ink } : COLUMN_HEAD;
    paint.line(column.label, head, right, top + TOTALS_HEAD_PAD_Y, 'right');
    const cell = fitted(
      paint,
      column.value,
      grand ? GRAND_TOTAL_CELL : TOTAL_CELL,
      width,
    );
    paint.line(
      column.value,
      cell,
      right,
      rowTop + (rowHeight - paint.lineHeight(cell)) / 2,
      'right',
    );
  });
  const tableBottom = rowTop + rowHeight;
  paint.frame(MARGIN_X, top, CONTENT_WIDTH, tableBottom - top, COLORS.goldLine);

  const totalTop = tableBottom + SECTION_GAP;
  const right = MARGIN_X + CONTENT_WIDTH;
  paint.line(model.totalLabel, TOTAL_LABEL, right, totalTop, 'right');
  const labelRight =
    right - paint.width(model.totalLabel, TOTAL_LABEL) - 16 * PX;
  // Same baseline as the amount.
  const baselineShift =
    (paint.lineHeight(TOTAL_LABEL) + CAP_HEIGHT * TOTAL_LABEL.px * PX) / 2 -
    (paint.lineHeight(LABEL) + CAP_HEIGHT * LABEL.px * PX) / 2;
  paint.line(
    'Total à rembourser',
    LABEL,
    labelRight,
    totalTop + baselineShift,
    'right',
  );
}

/** `style`, its size reduced until `text` fits `width`. */
function fitted(
  paint: Painter,
  text: string,
  style: TextStyle,
  width: number,
): TextStyle {
  const natural = paint.width(text, style);
  return natural <= width
    ? style
    : { ...style, px: (style.px * width) / natural };
}

const FOOTER: TextStyle = { font: 'regular', px: 11, color: COLORS.grey };
const FOOTER_PAD_TOP = 10 * PX;

function footerHeight(paint: Painter): number {
  return PX + FOOTER_PAD_TOP + paint.lineHeight(FOOTER);
}

function drawFooter(paint: Painter, page: number, pageCount: number): void {
  const top = PAGE_HEIGHT - MARGIN_Y - footerHeight(paint);
  paint.rule(MARGIN_X, top, CONTENT_WIDTH, COLORS.rule);
  const textTop = top + PX + FOOTER_PAD_TOP;
  paint.line('Montants en euros', FOOTER, MARGIN_X, textTop);
  paint.line(
    `Page ${page} / ${pageCount}`,
    FOOTER,
    MARGIN_X + CONTENT_WIDTH,
    textTop,
    'right',
  );
}
