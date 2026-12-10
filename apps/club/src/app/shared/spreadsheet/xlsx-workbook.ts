import { strToU8, zipSync } from 'fflate';

export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** One sheet of strings; its first row is the header, written in bold. */
export interface XlsxSheet {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
}

const XML_DECLARATION =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONSHIPS_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELATIONSHIPS_NS =
  'http://schemas.openxmlformats.org/package/2006/relationships';
const SHEET_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument';

const MIN_COLUMN_WIDTH = 10;
const MAX_COLUMN_WIDTH = 50;
/** Room for the cell padding and the bold header around the longest text. */
const COLUMN_PADDING = 2;
/** Cell style index of the header: bold font (see `STYLES`). */
const HEADER_STYLE = 1;

/**
 * Characters XML 1.0 forbids (controls other than tab and line breaks,
 * U+FFFE, U+FFFF) and unpaired surrogates.
 */
const FORBIDDEN_XML_CHARS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Text safe inside an XML element or attribute. */
export function xmlText(value: string): string {
  return value
    .replace(FORBIDDEN_XML_CHARS, '')
    .replace(/[&<>"']/g, (c) => XML_ESCAPES[c]);
}

/**
 * Text of a shared string: spreadsheets read `_xHHHH_` as the character
 * U+HHHH, so the `_` opening such a sequence is itself escaped (`_x005F_`).
 */
function sharedStringText(value: string): string {
  return xmlText(value).replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_');
}

const CONTENT_TYPES =
  XML_DECLARATION +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  `<Override PartName="/xl/workbook.xml" ContentType="${SHEET_CONTENT_TYPE}.spreadsheetml.sheet.main+xml"/>` +
  `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_CONTENT_TYPE}.spreadsheetml.worksheet+xml"/>` +
  `<Override PartName="/xl/styles.xml" ContentType="${SHEET_CONTENT_TYPE}.spreadsheetml.styles+xml"/>` +
  `<Override PartName="/xl/sharedStrings.xml" ContentType="${SHEET_CONTENT_TYPE}.spreadsheetml.sharedStrings+xml"/>` +
  '</Types>';

const ROOT_RELATIONSHIPS =
  XML_DECLARATION +
  `<Relationships xmlns="${PACKAGE_RELATIONSHIPS_NS}">` +
  `<Relationship Id="rId1" Type="${RELATIONSHIPS_NS}/officeDocument" Target="xl/workbook.xml"/>` +
  '</Relationships>';

const WORKBOOK_RELATIONSHIPS =
  XML_DECLARATION +
  `<Relationships xmlns="${PACKAGE_RELATIONSHIPS_NS}">` +
  `<Relationship Id="rId1" Type="${RELATIONSHIPS_NS}/worksheet" Target="worksheets/sheet1.xml"/>` +
  `<Relationship Id="rId2" Type="${RELATIONSHIPS_NS}/styles" Target="styles.xml"/>` +
  `<Relationship Id="rId3" Type="${RELATIONSHIPS_NS}/sharedStrings" Target="sharedStrings.xml"/>` +
  '</Relationships>';

/** Fonts: 0 regular, 1 bold. Cell styles: 0 default, 1 bold header. */
const STYLES =
  XML_DECLARATION +
  `<styleSheet xmlns="${MAIN_NS}">` +
  '<fonts count="2">' +
  '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
  '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
  '</fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

/** Spreadsheet column letters: 0 → A, 25 → Z, 26 → AA. */
function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

function workbookXml(sheetName: string): string {
  return (
    XML_DECLARATION +
    `<workbook xmlns="${MAIN_NS}" xmlns:r="${RELATIONSHIPS_NS}">` +
    `<sheets><sheet name="${xmlText(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
    '</workbook>'
  );
}

/** Width of each column: its longest text, bounded. */
function columnWidths(rows: XlsxSheet['rows']): number[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((value, i) => {
      const width = Math.min(
        Math.max([...value].length + COLUMN_PADDING, MIN_COLUMN_WIDTH),
        MAX_COLUMN_WIDTH,
      );
      widths[i] = Math.max(widths[i] ?? MIN_COLUMN_WIDTH, width);
    });
  }
  return widths;
}

/**
 * Minimal `.xlsx` workbook of one sheet, every value a shared string (no
 * formula cell, so no value can run), an empty value left as a blank cell.
 */
export function xlsxWorkbook(sheet: XlsxSheet): Uint8Array {
  const strings: string[] = [];
  const stringIndexes = new Map<string, number>();
  let stringCount = 0;
  const sharedString = (value: string): number => {
    stringCount++;
    let index = stringIndexes.get(value);
    if (index === undefined) {
      index = strings.push(value) - 1;
      stringIndexes.set(value, index);
    }
    return index;
  };

  const rowsXml = sheet.rows
    .map((row, r) => {
      const style = r === 0 ? ` s="${HEADER_STYLE}"` : '';
      const cells = row
        .map((value, c) =>
          value === ''
            ? ''
            : `<c r="${columnName(c)}${r + 1}"${style} t="s"><v>${sharedString(value)}</v></c>`,
        )
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');

  const widths = columnWidths(sheet.rows);
  const colsXml =
    widths.length === 0
      ? ''
      : '<cols>' +
        widths
          .map(
            (width, i) =>
              `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`,
          )
          .join('') +
        '</cols>';

  const sheetXml =
    XML_DECLARATION +
    `<worksheet xmlns="${MAIN_NS}">` +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>';

  const sharedStringsXml =
    XML_DECLARATION +
    `<sst xmlns="${MAIN_NS}" count="${stringCount}" uniqueCount="${strings.length}">` +
    strings
      .map(
        (value) =>
          `<si><t xml:space="preserve">${sharedStringText(value)}</t></si>`,
      )
      .join('') +
    '</sst>';

  return zipSync({
    '[Content_Types].xml': strToU8(CONTENT_TYPES),
    '_rels/.rels': strToU8(ROOT_RELATIONSHIPS),
    'xl/workbook.xml': strToU8(workbookXml(sheet.name)),
    'xl/_rels/workbook.xml.rels': strToU8(WORKBOOK_RELATIONSHIPS),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml),
    'xl/styles.xml': strToU8(STYLES),
    'xl/sharedStrings.xml': strToU8(sharedStringsXml),
  });
}
