import { strFromU8, unzipSync } from 'fflate';

/** What the tests read back from a `.xlsx` built by `xlsxWorkbook`. */
export interface ReadWorkbook {
  /** Every zip entry, decoded as UTF-8, in archive order. */
  readonly files: Record<string, string>;
  readonly sheetName: string;
  /** Cell texts, shared strings resolved; a missing cell reads `''`. */
  readonly rows: string[][];
  /** Indexes of the rows whose cells all use a bold font. */
  readonly boldRows: number[];
  /** Width of each column, in column order. */
  readonly widths: number[];
}

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

function parse(name: string, xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error(`${name} is not well-formed XML`);
  }
  return doc;
}

function elements(parent: Document | Element, tag: string): Element[] {
  return Array.from(parent.getElementsByTagNameNS(MAIN_NS, tag));
}

/** Spreadsheets read `_xHHHH_` in a string as the character U+HHHH. */
function decodeOoxmlEscapes(text: string): string {
  return text.replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? '';
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

/**
 * Unzips a workbook, checks every XML part is well-formed and reads its
 * first sheet back as text.
 */
export function readXlsx(bytes: Uint8Array): ReadWorkbook {
  const entries = unzipSync(bytes);
  const files: Record<string, string> = {};
  const docs: Record<string, Document> = {};
  for (const [name, content] of Object.entries(entries)) {
    files[name] = strFromU8(content);
    docs[name] = parse(name, files[name]);
  }

  const sheetName =
    elements(docs['xl/workbook.xml'], 'sheet')[0]?.getAttribute('name') ?? '';
  const sharedStrings = elements(docs['xl/sharedStrings.xml'], 'si').map((si) =>
    decodeOoxmlEscapes(
      elements(si, 't')
        .map((t) => t.textContent ?? '')
        .join(''),
    ),
  );
  const boldStyles = new Set(
    elements(elements(docs['xl/styles.xml'], 'cellXfs')[0], 'xf').flatMap(
      (xf, i) => {
        const font = elements(docs['xl/styles.xml'], 'font')[
          Number(xf.getAttribute('fontId') ?? 0)
        ];
        return font && elements(font, 'b').length > 0 ? [i] : [];
      },
    ),
  );

  const sheet = docs['xl/worksheets/sheet1.xml'];
  const rows: string[][] = [];
  const boldRows: number[] = [];
  for (const row of elements(sheet, 'row')) {
    const index = Number(row.getAttribute('r')) - 1;
    const cells = elements(row, 'c');
    const values: string[] = rows[index] ?? [];
    for (const cell of cells) {
      if (cell.getAttribute('t') !== 's') {
        throw new Error(`cell ${cell.getAttribute('r')} is not a string`);
      }
      const value = elements(cell, 'v')[0]?.textContent ?? '';
      values[columnIndex(cell.getAttribute('r') ?? '')] =
        sharedStrings[Number(value)];
    }
    rows[index] = values;
    if (
      cells.length > 0 &&
      cells.every((c) => boldStyles.has(Number(c.getAttribute('s') ?? 0)))
    ) {
      boldRows.push(index);
    }
  }
  const columnCount = Math.max(0, ...rows.map((r) => r.length));
  const filled = rows.map((r) =>
    Array.from({ length: columnCount }, (_, i) => r[i] ?? ''),
  );

  const widths = elements(sheet, 'col').map((col) =>
    Number(col.getAttribute('width')),
  );
  return { files, sheetName, rows: filled, boldRows, widths };
}
