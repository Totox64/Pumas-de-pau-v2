/**
 * Expense reports contract (DF-023, DT-068): DTOs, limits and the pure rules
 * (amounts, totals per type, file names, storage levels) shared by the API,
 * the club app and the PDF export. A report belongs to a team or, with a
 * `null` team, to the Club (then it carries a purpose instead of a match).
 */
import { validLocalDate } from './events';
import { hasControlCharacter } from './public-documents';
import type { NamedRefDto } from './refs';

export const EXPENSE_TYPES = [
  'toll',
  'rental',
  'fuel',
  'hotel',
  'other',
] as const;
export type ExpenseType = (typeof EXPENSE_TYPES)[number];

/** Labels of the per-type totals ("Autres" gathers every hand-typed type). */
export const EXPENSE_TYPE_LABELS: Readonly<Record<ExpenseType, string>> = {
  toll: 'Autoroute',
  rental: 'Location',
  fuel: 'Essence',
  hotel: 'Hôtel',
  other: 'Autres',
};

export const EXPENSE_LINES_MAX = 50;
export const EXPENSE_TICKETS_MAX = 10;
export const EXPENSE_TICKET_MAX_BYTES = 5_000_000;
export const EXPENSE_TICKET_FORMATS = ['jpg', 'png', 'webp', 'pdf'] as const;
export type ExpenseTicketFormat = (typeof EXPENSE_TICKET_FORMATS)[number];
export const EXPENSE_TEXT_MAX = {
  place: 200,
  purpose: 200,
  otherLabel: 100,
  comment: 200,
  payeeName: 100,
  ticketName: 100,
} as const;
/** Display name of a report that belongs to no team. */
export const EXPENSE_CLUB_NAME = 'Club';
export const EXPENSE_AMOUNT_MAX_CENTS = 9_999_999;
export const EXPENSE_MATCH_WINDOW_DAYS = 92;
export const EXPENSE_STORAGE_ALERT_RATIO = 0.8;
export const EXPENSE_PHOTO_MAX_SIDE = 2000;
export const EXPENSE_REPORTS_BUREAU_URL = '/bureau-admin/notes-de-frais';

export type ExpenseState = 'unpaid' | 'paid';
export type ExpenseScope = 'coach' | 'bureau';
export type ExpensePayeeGroup = 'coaches' | 'players' | 'parents' | 'accounts';
export type StorageLevel = 'normal' | 'alert' | 'full';

export const EXPENSE_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  EXPENSE_REPORT_NOT_FOUND: 'EXPENSE_REPORT_NOT_FOUND',
  EXPENSE_REPORT_PAID: 'EXPENSE_REPORT_PAID',
  TEAM_FORBIDDEN: 'TEAM_FORBIDDEN',
  EXPENSE_TICKET_NOT_FOUND: 'EXPENSE_TICKET_NOT_FOUND',
  EXPENSE_TICKET_TOO_LARGE: 'EXPENSE_TICKET_TOO_LARGE',
  EXPENSE_TICKET_TYPE_REJECTED: 'EXPENSE_TICKET_TYPE_REJECTED',
  EXPENSE_TICKET_CONTENT_REJECTED: 'EXPENSE_TICKET_CONTENT_REJECTED',
  EXPENSE_TICKET_LIMIT_REACHED: 'EXPENSE_TICKET_LIMIT_REACHED',
  STORAGE_FULL: 'STORAGE_FULL',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
} as const;
export type ExpenseErrorCode = keyof typeof EXPENSE_ERROR_CODES;

/** `otherLabel` is set if and only if `type === 'other'`; amount in cents, > 0. */
export interface ExpenseLineDto {
  readonly type: ExpenseType;
  readonly otherLabel: string | null;
  readonly amountCents: number;
  readonly comment: string | null;
}

export interface ExpenseTicketDto {
  readonly id: string;
  readonly fileName: string;
  readonly format: ExpenseTicketFormat;
  readonly sizeBytes: number;
}

export interface ExpenseMatchRefDto {
  readonly id: string;
  readonly startsAt: string;
  readonly location: string | null;
}

export interface ExpenseReportDto {
  readonly id: string;
  /** `null` for a Club report (no team). */
  readonly teamId: string | null;
  readonly teamName: string | null;
  readonly place: string | null;
  /** Set if and only if the report is a Club report. */
  readonly purpose: string | null;
  readonly tripDate: string;
  readonly match: ExpenseMatchRefDto | null;
  readonly payeeUserId: string | null;
  readonly payeeName: string;
  /** `null` once the depositor's account has been deleted. */
  readonly createdById: string | null;
  readonly createdByName: string;
  readonly createdAt: string;
  readonly totalCents: number;
  readonly state: ExpenseState;
  readonly paidOn: string | null;
  readonly paidByName: string | null;
  readonly exportedOn: string | null;
  readonly ticketCount: number;
}

export interface ExpenseReportDetailDto extends ExpenseReportDto {
  readonly lines: readonly ExpenseLineDto[];
  readonly tickets: readonly ExpenseTicketDto[];
}

export interface ExpenseStorageDto {
  readonly usedBytes: number;
  readonly limitBytes: number;
}

export interface ExpenseReportsResponse {
  readonly reports: readonly ExpenseReportDto[];
  readonly teams: readonly NamedRefDto[];
  readonly ticketStorageFull: boolean;
  readonly storage: ExpenseStorageDto | null;
}

export interface ExpenseReportResponse {
  readonly report: ExpenseReportDetailDto;
}

export interface ExpenseTicketResponse {
  readonly ticket: ExpenseTicketDto;
}

export interface ExpensePayeeDto {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly group: ExpensePayeeGroup;
}

export interface ExpenseFormOptionsResponse {
  readonly matches: readonly ExpenseMatchRefDto[];
  readonly payees: readonly ExpensePayeeDto[];
}

export interface ExpenseReportInput {
  readonly teamId: string | null;
  readonly place: string | null;
  readonly purpose: string | null;
  readonly tripDate: string;
  readonly eventId: string | null;
  readonly payeeUserId: string | null;
  readonly payeeName: string | null;
  readonly lines: readonly ExpenseLineDto[];
}

// ---------------------------------------------------------------- amounts

const AMOUNT_TEXT = /^\d{0,5}(?:[.,]\d{0,2})?$/;

/**
 * Parses a typed euro amount to cents without any floating-point maths.
 * Empty text is 0; anything malformed or above the cap is `null`.
 */
export function parseEuroAmount(text: string): number | null {
  const compact = text.replace(/\s/g, '');
  if (compact === '') return 0;
  if (!AMOUNT_TEXT.test(compact) || !/\d/.test(compact)) return null;
  const [whole = '', fraction = ''] = compact.split(/[.,]/);
  const cents =
    Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0') || '0');
  return cents <= EXPENSE_AMOUNT_MAX_CENTS ? cents : null;
}

const AMOUNT_FORMAT = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `1 234,56` (no euro sign). */
export function formatAmount(cents: number): string {
  return AMOUNT_FORMAT.format(cents / 100);
}

/** `1 234,56 €`. */
export function formatEuros(cents: number): string {
  return `${formatAmount(cents)}\u00a0€`;
}

/** Value of an amount input: `12,40`, or empty for 0. */
export function euroInputValue(cents: number): string {
  if (cents === 0) return '';
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  return `${whole},${fraction}`;
}

// ----------------------------------------------------------------- totals

export function expenseLineLabel(
  line: Pick<ExpenseLineDto, 'type' | 'otherLabel'>,
): string {
  return line.type === 'other'
    ? (line.otherLabel ?? EXPENSE_TYPE_LABELS.other)
    : EXPENSE_TYPE_LABELS[line.type];
}

export function expenseTypeTotals(
  lines: readonly Pick<ExpenseLineDto, 'type' | 'amountCents'>[],
): Record<ExpenseType, number> {
  const totals: Record<ExpenseType, number> = {
    toll: 0,
    rental: 0,
    fuel: 0,
    hotel: 0,
    other: 0,
  };
  for (const line of lines) totals[line.type] += line.amountCents;
  return totals;
}

export function expenseTotal(
  lines: readonly Pick<ExpenseLineDto, 'type' | 'amountCents'>[],
): number {
  return lines.reduce((sum, line) => sum + line.amountCents, 0);
}

export function isClubReport(r: { teamId: string | null }): boolean {
  return r.teamId === null;
}

/** Team name, or `Club` for a report without team. */
export function expenseTeamName(r: { teamName: string | null }): string {
  return r.teamName ?? EXPENSE_CLUB_NAME;
}

/** Team and place (the place as typed), or `Club` and purpose. */
export function expenseReportLabel(
  r: Pick<ExpenseReportDto, 'teamId' | 'teamName' | 'place' | 'purpose'>,
): string {
  return isClubReport(r)
    ? `${EXPENSE_CLUB_NAME} · ${r.purpose ?? ''}`
    : `${expenseTeamName(r)} · ${r.place ?? ''}`;
}

// ---------------------------------------------------------------- tickets

const TICKET_EXTENSIONS: Readonly<Record<string, ExpenseTicketFormat>> = {
  jpg: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  pdf: 'pdf',
};

/** Format deduced from the file extension, or `null` when not accepted. */
export function expenseTicketFormatOf(
  fileName: string,
): ExpenseTicketFormat | null {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return null;
  return TICKET_EXTENSIONS[fileName.slice(dot + 1).toLowerCase()] ?? null;
}

/** Safe display name: last path segment, no control chars, 100 chars max. */
export function normalizeTicketName(raw: string): string {
  const segment = raw.split(/[/\\]/).pop() ?? '';
  const name = [...segment]
    .filter((ch) => !hasControlCharacter(ch))
    .join('')
    .trim();
  if (name === '') return 'ticket';
  const max = EXPENSE_TEXT_MAX.ticketName;
  // Cut by code points so a surrogate pair is never split.
  const points = [...name];
  if (points.length <= max) return name;
  const dot = points.lastIndexOf('.');
  const extension =
    dot > 0 && points.length - dot <= 10 ? points.slice(dot) : [];
  return points.slice(0, max - extension.length).join('') + extension.join('');
}

// ---------------------------------------------------------------- storage

export function storageLevel(
  usedBytes: number,
  limitBytes: number,
): StorageLevel {
  if (limitBytes <= 0 || usedBytes >= limitBytes) return 'full';
  return usedBytes > limitBytes * EXPENSE_STORAGE_ALERT_RATIO
    ? 'alert'
    : 'normal';
}

/** Whole `Mo` while they round below 1000, else `1,2 Go` (1 Go = 10^9 bytes). */
export function formatStorage(bytes: number): string {
  const megabytes = Math.round(bytes / 1e6);
  if (megabytes >= 1000) {
    const tenths = Math.round(bytes / 1e8) / 10;
    return `${String(tenths).replace('.', ',')} Go`;
  }
  return `${megabytes} Mo`;
}

// --------------------------------------------------------------- archives

function archivePart(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** `2026-11-22_U15_Etcheverry-Laurent`: only `[A-Za-z0-9_-]`. */
export function expenseArchiveBaseName(r: {
  tripDate: string;
  teamName: string | null;
  payeeName: string;
}): string {
  const [first = '', ...rest] = r.payeeName.trim().split(/\s+/);
  const person =
    [archivePart(rest.join(' ')), archivePart(first)]
      .filter((part) => part !== '')
      .join('-') || 'note';
  return `${archivePart(r.tripDate) || 'note'}_${archivePart(expenseTeamName(r)) || 'note'}_${person}`;
}

// ------------------------------------------------------------------ input

export function isExpenseState(v: unknown): v is ExpenseState {
  return v === 'unpaid' || v === 'paid';
}

export function isExpenseScope(v: unknown): v is ExpenseScope {
  return v === 'coach' || v === 'bureau';
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Trimmed text within 1..max chars and without control chars, else `null`. */
function requiredText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const text = v.trim();
  if (text === '' || text.length > max || hasControlCharacter(text)) {
    return null;
  }
  return text;
}

/** `undefined` marks an invalid value; `null` an absent one. */
function optionalText(v: unknown, max: number): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== 'string') return undefined;
  if (v.trim() === '') return null;
  return requiredText(v, max) ?? undefined;
}

function parseLine(raw: unknown): ExpenseLineDto | null {
  if (!isRecord(raw)) return null;
  const type = EXPENSE_TYPES.find((t) => t === raw['type']);
  if (!type) return null;
  const amountCents = raw['amountCents'];
  if (
    typeof amountCents !== 'number' ||
    !Number.isInteger(amountCents) ||
    amountCents < 1 ||
    amountCents > EXPENSE_AMOUNT_MAX_CENTS
  ) {
    return null;
  }
  const otherLabel =
    type === 'other'
      ? requiredText(raw['otherLabel'], EXPENSE_TEXT_MAX.otherLabel)
      : null;
  if (type === 'other' && otherLabel === null) return null;
  const comment = optionalText(
    raw['comment'] ?? null,
    EXPENSE_TEXT_MAX.comment,
  );
  if (comment === undefined) return null;
  return { type, otherLabel, amountCents, comment };
}

/** Validates and normalizes an expense report body; `null` when invalid. */
export function parseExpenseReportInput(
  body: unknown,
): ExpenseReportInput | null {
  if (!isRecord(body)) return null;
  // An absent `teamId` is invalid: only an explicit `null` means the Club.
  const rawTeamId = body['teamId'];
  const teamId = rawTeamId === null ? null : requiredText(rawTeamId, 100);
  if (rawTeamId !== null && teamId === null) return null;
  const tripDate = validLocalDate(body['tripDate']);
  if (tripDate === null) return null;

  const eventId = body['eventId'];
  if (eventId !== null && typeof eventId !== 'string') return null;

  let place: string | null;
  let purpose: string | null;
  if (teamId === null) {
    purpose = requiredText(body['purpose'], EXPENSE_TEXT_MAX.purpose);
    const optionalPlace = optionalText(
      body['place'] ?? null,
      EXPENSE_TEXT_MAX.place,
    );
    if (purpose === null || optionalPlace === undefined) return null;
    if (eventId !== null && eventId !== '') return null;
    place = optionalPlace;
  } else {
    place = requiredText(body['place'], EXPENSE_TEXT_MAX.place);
    const optionalPurpose = optionalText(
      body['purpose'] ?? null,
      EXPENSE_TEXT_MAX.purpose,
    );
    if (place === null || optionalPurpose !== null) return null;
    purpose = null;
  }

  const payeeUserId = body['payeeUserId'];
  if (payeeUserId !== null && typeof payeeUserId !== 'string') return null;
  const payeeName = optionalText(
    body['payeeName'] ?? null,
    EXPENSE_TEXT_MAX.payeeName,
  );
  const userId = payeeUserId === '' ? null : payeeUserId;
  if (payeeName === undefined || (userId === null) === (payeeName === null)) {
    return null;
  }

  const rawLines = body['lines'];
  if (
    !Array.isArray(rawLines) ||
    rawLines.length < 1 ||
    rawLines.length > EXPENSE_LINES_MAX
  ) {
    return null;
  }
  const lines: ExpenseLineDto[] = [];
  for (const raw of rawLines) {
    const line = parseLine(raw);
    if (line === null) return null;
    lines.push(line);
  }
  return {
    teamId,
    place,
    purpose,
    tripDate,
    eventId: eventId === '' ? null : eventId,
    payeeUserId: userId,
    payeeName,
    lines,
  };
}
