import {
  STAT_FAMILIES,
  type GameRowDto,
  type SeasonRowDto,
  type SiteRowDto,
  type StatColumnDto,
  type StatFamily,
  type StatFamilyTables,
  type StatLevelDto,
  type StatTableDto,
} from '@pumas/shared-contracts';
import { WbscError, safeWbscLink } from './wbsc-client';

/**
 * Federation site payloads to normalized values (string/regex extraction:
 * no DOM in Workers). Only extracted text, numbers and checked links leave
 * this module, never site HTML. A missing required part throws
 * `WbscError('format', step)`; a missing optional part reads as `null`.
 */

function formatError(step: string): WbscError {
  console.error(`wbsc: ${step} format inattendu`);
  return new WbscError('format', step);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Integer id (number or digit string) as a string, or a non-empty trimmed string. */
function idString(value: unknown): string | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return String(value);
  }
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  return null;
}

// ---------------------------------------------------------------- HTML text

const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
]);

/** Single pass: `&amp;quot;` reads `&quot;`; unknown entities stay as is. */
function decodeEntities(text: string): string {
  return text.replace(
    /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (entity, body: string) => {
      if (body[0] !== '#') return NAMED_ENTITIES.get(body) ?? entity;
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    },
  );
}

/** A tag, quoted attribute values may hold `>`. */
const TAG = /<(?:[^>"']|"[^"]*"|'[^']*')*>/g;

export function htmlText(fragment: string): string {
  const stripped = fragment.replace(/<!--[\s\S]*?-->/g, ' ').replace(TAG, ' ');
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim();
}

export function htmlLinks(fragment: string): string[] {
  const links: string[] = [];
  for (const match of fragment.matchAll(
    /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
  )) {
    const link = safeWbscLink(decodeEntities(match[1] ?? match[2]).trim());
    if (link) links.push(link);
  }
  return links;
}

/** Attributes of an opening tag body, names lower-cased, values decoded. */
function tagAttributes(tagBody: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const match of tagBody.matchAll(
    /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
  )) {
    const name = match[1].toLowerCase();
    if (!attributes.has(name)) {
      attributes.set(
        name,
        decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''),
      );
    }
  }
  return attributes;
}

function hasClass(attributes: Map<string, string>, name: string): boolean {
  return (attributes.get('class') ?? '').split(/\s+/).includes(name);
}

// ---------------------------------------------------------------- Team page

/** A roster row of the team page (the contract's site row). */
export type SiteRosterRow = SiteRowDto;

export interface TeamPage {
  readonly championshipName: string;
  readonly teamName: string;
  readonly season: string;
  readonly roster: readonly SiteRosterRow[];
  readonly fedId: string | null;
  readonly eventId: string | null;
  readonly level: string | null;
}

/** `<h3>Roster</h3>` then its table (no other `<h3>` in between). */
const ROSTER_TABLE =
  /<h3\b[^>]*>\s*Roster\s*<\/h3>(?:(?!<h3\b)[\s\S])*?(<table\b[\s\S]*?<\/table>)/i;
const TABLE_CELL = /<td\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/td>/gi;

function rosterRow(rowHtml: string): SiteRosterRow | null {
  const cells = [...rowHtml.matchAll(TABLE_CELL)];
  const playerCell = cells.find((cell) =>
    hasClass(tagAttributes(cell[1]), 'player'),
  );
  if (!playerCell) return null;
  const siteRowId = htmlLinks(playerCell[2])
    .map((link) => /\/players\/(\d+)\/?$/.exec(new URL(link).pathname)?.[1])
    .find((id) => id !== undefined);
  if (!siteRowId) return null;
  const name = /<strong\b[^>]*>([\s\S]*?)<\/strong>([\s\S]*)/i.exec(
    playerCell[2],
  );
  const yearText = htmlText(cells[cells.length - 1][2]);
  return {
    siteRowId,
    firstName: name ? htmlText(name[2]) : '',
    lastName: htmlText(name ? name[1] : playerCell[2]),
    birthYear: /^\d{4}$/.test(yearText) ? Number(yearText) : null,
  };
}

export function parseTeamPage(html: string): TeamPage {
  const step = 'page équipe';
  const table = ROSTER_TABLE.exec(html)?.[1];
  const championshipName = htmlText(
    /class="[^"]*\bteam-heading\b[^"]*"[^>]*>\s*<h4\b[^>]*>([\s\S]*?)<\/h4>/i.exec(
      html,
    )?.[1] ?? '',
  );
  const teamName = htmlText(
    /<header\b[^>]*>\s*<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '',
  );
  const season =
    /(?:^|\s)(\d{4})$/.exec(championshipName)?.[1] ??
    /\/events\/(\d{4})-[a-z0-9-]+\/teams\//i.exec(html)?.[1];
  if (!table || !championshipName || !teamName || !season) {
    throw formatError(step);
  }
  const roster: SiteRosterRow[] = [];
  for (const row of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const parsed = rosterRow(row[1]);
    if (parsed) roster.push(parsed);
  }
  return {
    championshipName,
    teamName,
    season,
    roster,
    fedId: null,
    eventId: null,
    level: null,
  };
}

// -------------------------------------------------------------- Player page

export interface PlayerProfile {
  readonly globalPlayerId: string;
  readonly fedId: string;
  readonly eventId: string | null;
  readonly level: string | null;
  readonly levels: readonly StatLevelDto[];
  readonly federationUrl: string | null;
}

const OPENING_DIV = /<div\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
/** The « Carrière complète » button's link (no other link in between). */
const FULL_CAREER_LINK =
  /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>(?:(?!<\/?a\b)[\s\S])*?Carrière complète/i;

function routePlayerId(route: string | undefined): string | null {
  if (!route) return null;
  try {
    const id = new URL(route).searchParams.get('pId');
    return id && /^\d+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function jsonAttribute(value: string | undefined): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function readLevels(elementRS: unknown): StatLevelDto[] {
  const categories = isObject(elementRS) ? elementRS['categories'] : undefined;
  if (!Array.isArray(categories)) return [];
  return categories.flatMap((category) => {
    const key = isObject(category) ? idString(category['value']) : null;
    const label = isObject(category) ? category['text'] : undefined;
    return key && typeof label === 'string' && label.trim() !== ''
      ? [{ key, label: label.trim() }]
      : [];
  });
}

export function parsePlayerProfile(html: string): PlayerProfile {
  const step = 'page joueur';
  const module = [...html.matchAll(OPENING_DIV)]
    .map((tag) => tagAttributes(tag[1]))
    .find((attributes) => hasClass(attributes, 'recap-player-module'));
  const globalPlayerId = routePlayerId(module?.get('data-route'));
  const filters = jsonAttribute(module?.get('data-filters'));
  const fedId = isObject(filters) ? idString(filters['fedId']) : null;
  if (!globalPlayerId || !isObject(filters) || !fedId) {
    throw formatError(step);
  }
  const careerLink = FULL_CAREER_LINK.exec(html);
  const href = careerLink ? tagAttributes(careerLink[1]).get('href') : null;
  return {
    globalPlayerId,
    fedId,
    eventId: idString(filters['eventId']),
    level: idString(filters['categoryId']),
    levels: readLevels(filters['elementRS']),
    federationUrl: href ? safeWbscLink(href.trim()) : null,
  };
}

// ------------------------------------------------------------ Values

interface ScaleFormat {
  readonly decimals: number;
  readonly leadingZero: boolean;
}

const THOUSANDTHS: ScaleFormat = { decimals: 3, leadingZero: false };

/** Championship endpoint integers (fixtures README: `268` ↦ `.268`, `90` ↦ `90`). */
export const EVENT_COLUMN_FORMATS: Readonly<Record<string, ScaleFormat>> = {
  avg: THOUSANDTHS,
  slg: THOUSANDTHS,
  obp: THOUSANDTHS,
  ops: THOUSANDTHS,
  bavg: THOUSANDTHS,
  fldp: THOUSANDTHS,
  sbap: { decimals: 0, leadingZero: true },
};

/** Player endpoint columns sent as JSON numbers with decimals (`3` ↦ `3.00`). */
const PLAYER_DECIMAL_COLUMNS: readonly string[] = ['pitch_whip', 'era'];

function scaled(raw: number, format: ScaleFormat): string {
  const text = (raw / 10 ** format.decimals).toFixed(format.decimals);
  return !format.leadingZero && text.startsWith('0.') ? text.slice(1) : text;
}

export function eventValue(columnKey: string, raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return '';
  return Object.hasOwn(EVENT_COLUMN_FORMATS, columnKey)
    ? scaled(raw, EVENT_COLUMN_FORMATS[columnKey])
    : String(raw);
}

interface SiteColumn extends StatColumnDto {
  /** `format: true` in the site header: a thousandths column. */
  readonly thousandths: boolean;
}

/** Player endpoint: strings kept, numbers to display strings. */
function playerValue(column: SiteColumn, raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return '';
  if (column.thousandths && Number.isInteger(raw)) {
    return scaled(raw, THOUSANDTHS);
  }
  return Number.isInteger(raw) && !PLAYER_DECIMAL_COLUMNS.includes(column.key)
    ? String(raw)
    : raw.toFixed(2);
}

function readColumns(headers: unknown, step: string): SiteColumn[] {
  if (!Array.isArray(headers)) throw formatError(step);
  return headers.map((header) => {
    const key = isObject(header) ? header['column'] : undefined;
    if (!isObject(header) || typeof key !== 'string' || key === '') {
      throw formatError(step);
    }
    const label = typeof header['label'] === 'string' ? header['label'] : '';
    const title =
      typeof header['tooltip'] === 'string' ? htmlText(header['tooltip']) : '';
    return {
      key,
      label: htmlText(label) || key,
      title: title || null,
      thousandths: header['format'] === true,
    };
  });
}

function columnDtos(columns: readonly SiteColumn[]): StatColumnDto[] {
  return columns.map(({ key, label, title }) => ({ key, label, title }));
}

function rowValues(
  row: Record<string, unknown>,
  columns: readonly SiteColumn[],
): string[] {
  return columns.map((column) => playerValue(column, row[column.key]));
}

// --------------------------------------------------- Player endpoint tables

export type SiteTables<R> = StatFamilyTables<R>;

function readFamilies<R>(
  json: unknown,
  step: string,
  leadingKeys: readonly string[],
  readRow: (row: Record<string, unknown>, values: string[], step: string) => R,
  sort: (rows: R[]) => R[],
): StatFamilyTables<R> {
  if (!isObject(json) || !isObject(json['tableHeaders'])) {
    throw formatError(step);
  }
  const headers = json['tableHeaders'];
  const totalsRow = isObject(json['totalsRow']) ? json['totalsRow'] : {};
  const tables: Partial<Record<StatFamily, StatTableDto<R>>> = {};
  for (const family of STAT_FAMILIES) {
    const body = json[family];
    if (body === undefined || (Array.isArray(body) && body.length === 0)) {
      continue;
    }
    if (!Array.isArray(body)) throw formatError(step);
    const columns = readColumns(headers[family], step).filter(
      (column) => !leadingKeys.includes(column.key),
    );
    const rows = body.map((row: unknown) => {
      if (!isObject(row)) throw formatError(step);
      return readRow(row, rowValues(row, columns), step);
    });
    const totals = totalsRow[family];
    tables[family] = {
      columns: columnDtos(columns),
      rows: sort(rows),
      totals: isObject(totals) ? rowValues(totals, columns) : null,
    };
  }
  return tables;
}

export function parseCareer(json: unknown): StatFamilyTables<SeasonRowDto> {
  return readFamilies<SeasonRowDto>(
    json,
    'carrière',
    ['year', 'teamcode'],
    (row, values, step) => {
      const season = idString(row['year']);
      if (!season) throw formatError(step);
      const club = row['teamcode'];
      return {
        season,
        club: typeof club === 'string' ? club.trim() : '',
        values,
      };
    },
    (rows) =>
      [...rows].sort((a, b) =>
        a.season === b.season ? 0 : a.season < b.season ? 1 : -1,
      ),
  );
}

function gameDate(label: string): string | null {
  const ordered = /data-info-order\s*=\s*["'](\d{4}-\d{2}-\d{2})\b/i.exec(
    label,
  );
  if (ordered) return ordered[1];
  const shown = /<small\b[^>]*>\s*(\d{2})\/(\d{2})\/(\d{4})\s*<\/small>/i.exec(
    label,
  );
  return shown ? `${shown[3]}-${shown[2]}-${shown[1]}` : null;
}

export function parseGameLogs(json: unknown): StatFamilyTables<GameRowDto> {
  return readFamilies<GameRowDto>(
    json,
    'matchs',
    ['gamelabel'],
    (row, values, step) => {
      const label = row['gamelabel'];
      const date = typeof label === 'string' ? gameDate(label) : null;
      if (typeof label !== 'string' || !date) throw formatError(step);
      return {
        date,
        matchup: htmlText(label.split(/<br\b[^>]*>/i)[0]),
        gameSheetUrl: htmlLinks(label)[0] ?? null,
        values,
      };
    },
    // Array#sort is stable: site order kept on ties.
    (rows) =>
      [...rows].sort((a, b) =>
        a.date === b.date ? 0 : a.date < b.date ? -1 : 1,
      ),
  );
}

// ---------------------------------------------- Championship endpoint tables

export interface SiteEventPlayerRow {
  readonly siteRowId: string;
  readonly wbscTeamId: string;
  readonly values: readonly string[];
}

export interface SiteEventTeamRow {
  readonly wbscTeamId: string | null;
  readonly name: string;
  readonly values: readonly string[];
}

function readEventTable<R>(
  json: unknown,
  step: string,
  excludedKeys: readonly string[],
  readRow: (row: Record<string, unknown>, values: string[]) => R | null,
): StatTableDto<R> {
  if (!isObject(json) || !Array.isArray(json['data'])) throw formatError(step);
  const columns = readColumns(json['headers'], step).filter(
    (column) => !excludedKeys.includes(column.key),
  );
  const rows = json['data'].map((row: unknown) => {
    const parsed = isObject(row)
      ? readRow(
          row,
          columns.map((column) => eventValue(column.key, row[column.key])),
        )
      : null;
    if (!parsed) throw formatError(step);
    return parsed;
  });
  return { columns: columnDtos(columns), rows, totals: null };
}

export function parseEventPlayers(
  json: unknown,
): StatTableDto<SiteEventPlayerRow> {
  return readEventTable<SiteEventPlayerRow>(
    json,
    'joueurs du championnat',
    ['name', 'teamcode'],
    (row, values) => {
      const link = row['link'];
      const siteRowId =
        typeof link === 'string'
          ? /\/players\/(\d+)\/?$/.exec(link.trim())?.[1]
          : undefined;
      const wbscTeamId = idString(row['teamid']);
      return siteRowId && wbscTeamId ? { siteRowId, wbscTeamId, values } : null;
    },
  );
}

export function parseEventTeams(json: unknown): StatTableDto<SiteEventTeamRow> {
  return readEventTable<SiteEventTeamRow>(
    json,
    'équipes du championnat',
    ['name'],
    (row, values) => {
      const name = row['name'];
      return typeof name === 'string'
        ? { wbscTeamId: idString(row['teamid']), name: htmlText(name), values }
        : null;
    },
  );
}
