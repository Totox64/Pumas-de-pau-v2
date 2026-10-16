/**
 * Diploma validity rules shared by the API and the web app: held diplomas
 * with an obtained date, configurable validity durations, effective
 * diplomas (the ones that still count) and the Officials screen DTOs.
 * Dates are `YYYY-MM-DD` strings; "today" is always passed in (club date).
 */
import { DIPLOMA_CODES, isDiplomaCode, type DiplomaCode } from './officials';

export interface HeldDiplomaDto {
  readonly code: DiplomaCode;
  readonly obtainedAt: string | null;
}

/** Upper bound of a validity duration, in years (lower bound: 1). */
export const VALIDITY_YEARS_MAX = 99;

/** Validity duration in years per diploma; `null` means it never expires. */
export type ValidityYears = Readonly<Record<DiplomaCode, number | null>>;

const DEFAULT_DURATIONS: Partial<Record<DiplomaCode, number>> = {
  UC_REGLE: 2,
  AJ: 4,
  AI: 3,
  DFA: 4,
  EF1: 4,
};

export const DEFAULT_VALIDITY_YEARS = Object.fromEntries(
  DIPLOMA_CODES.map((code) => [code, DEFAULT_DURATIONS[code] ?? null]),
) as ValidityYears;

export type DiplomaValidity = 'valid' | 'invalid' | 'missing-date';

/** Last date with a four-digit year: string comparison stays valid up to it. */
const LAST_ISO_DATE = '9999-12-31';

/**
 * Adds whole years to an ISO date, keeping day and month; 29 February falls
 * back to 28 February in non-leap target years. A result beyond year 9999
 * is capped at {@link LAST_ISO_DATE} (never throws, never an extended year).
 */
export function addYears(date: string, years: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const result = new Date(Date.UTC(y + years, m - 1, d));
  if (Number.isNaN(result.getTime()) || result.getUTCFullYear() > 9999) {
    return LAST_ISO_DATE;
  }
  if (result.getUTCMonth() !== m - 1) {
    result.setUTCDate(0); // overflowed into next month: last day of target month
  }
  return result.toISOString().slice(0, 10);
}

/** Validity of one held diploma; valid through its expiry day inclusive. */
export function diplomaValidity(
  obtainedAt: string | null,
  validityYears: number | null,
  today: string,
): { validity: DiplomaValidity; expiresAt: string | null } {
  if (validityYears === null) return { validity: 'valid', expiresAt: null };
  if (obtainedAt === null) return { validity: 'missing-date', expiresAt: null };
  const expiresAt = addYears(obtainedAt, validityYears);
  return { validity: expiresAt >= today ? 'valid' : 'invalid', expiresAt };
}

/** Reference year for activity: the previous civil year. */
export function referenceYear(today: string): number {
  return Number(today.slice(0, 4)) - 1;
}

/**
 * Diplomas that still count: everything except the `invalid` ones (a missing
 * date keeps the diploma). Result follows the contract order.
 */
export function effectiveDiplomaCodes(
  held: readonly HeldDiplomaDto[],
  years: ValidityYears,
  today: string,
): DiplomaCode[] {
  const kept = new Set(
    held
      .filter(
        (h) =>
          diplomaValidity(h.obtainedAt, years[h.code], today).validity !==
          'invalid',
      )
      .map((h) => h.code),
  );
  return DIPLOMA_CODES.filter((code) => kept.has(code));
}

/** Strict ISO date, real calendar day, not after `today`; else `null`. */
export function validObtainedDate(
  value: unknown,
  today: string,
): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  if (new Date(time).toISOString().slice(0, 10) !== value) return null;
  return value <= today ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads `body.diplomas`: known codes, each at most once, valid dates; sorted by contract. */
export function parseHeldDiplomas(
  body: unknown,
  today: string,
): HeldDiplomaDto[] | null {
  if (!isRecord(body) || !Array.isArray(body['diplomas'])) return null;
  const byCode = new Map<DiplomaCode, HeldDiplomaDto>();
  for (const item of body['diplomas'] as unknown[]) {
    if (!isRecord(item) || !isDiplomaCode(item['code'])) return null;
    if (byCode.has(item['code'])) return null;
    const raw = item['obtainedAt'];
    let obtainedAt: string | null = null;
    if (raw !== null) {
      obtainedAt = validObtainedDate(raw, today);
      if (obtainedAt === null) return null;
    }
    byCode.set(item['code'], { code: item['code'], obtainedAt });
  }
  return DIPLOMA_CODES.flatMap((code) => byCode.get(code) ?? []);
}

function isValidityYears(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= VALIDITY_YEARS_MAX
  );
}

/**
 * Reads `body.validityYears`: every key required, integer from 1 to
 * {@link VALIDITY_YEARS_MAX} or `null`.
 */
export function parseValidityYears(body: unknown): ValidityYears | null {
  if (!isRecord(body) || !isRecord(body['validityYears'])) return null;
  const raw = body['validityYears'];
  const result: Partial<Record<DiplomaCode, number | null>> = {};
  for (const code of DIPLOMA_CODES) {
    if (!(code in raw)) return null;
    const v = raw[code];
    if (v === null) result[code] = null;
    else if (isValidityYears(v)) {
      result[code] = v;
    } else return null;
  }
  return result as ValidityYears;
}

export interface OverviewDiplomaDto {
  readonly code: DiplomaCode;
  readonly obtainedAt: string | null;
  readonly active: boolean | null;
  readonly validity: DiplomaValidity;
  readonly expiresAt: string | null;
}

export interface OverviewPersonDto {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly isOfficial: boolean;
  readonly diplomas: readonly OverviewDiplomaDto[];
}

export interface OfficialsOverviewResponse {
  readonly referenceYear: number;
  readonly validityYears: ValidityYears;
  readonly people: readonly OverviewPersonDto[];
}

export interface UpdateValidityYearsRequest {
  readonly validityYears: ValidityYears;
}
