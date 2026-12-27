import { addDays } from './club-time';
import type { InvitableRole } from './events';
import type { NamedRefDto } from './refs';

export const ATTENDANCE_STATUSES = ['present', 'absent'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export const INVITEES_MODES = ['team', 'selection'] as const;
export type InviteesMode = (typeof INVITEES_MODES)[number];
export const INVITE_LEAD_DAYS = { min: 0, max: 365, default: 7 } as const;

/** Smallest lead time of a series (or of its grouped edit): `0` is for a single event. */
export const SERIES_LEAD_DAYS_MIN = 1;
export const REMINDER_MIN_INTERVAL_MINUTES = 24 * 60;
export type ResponsesChoice = 'keep' | 'reset';
export const MAX_INVITEES = 500;

/** Invitation state of an event; every instant is club local time. */
export interface EventInvitationDto {
  readonly leadDays: number;
  readonly inviteAt: string;
  readonly launchedAt: string | null;
  readonly reminderAt: string | null;
  readonly reminderSentAt: string | null;
  readonly mode: InviteesMode;
  readonly frozenAt: string | null;
}

/** The value when it is an integer lead time in range, else `null`. */
export function validLeadDays(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= INVITE_LEAD_DAYS.min &&
    value <= INVITE_LEAD_DAYS.max
    ? value
    : null;
}

/** Like `validLeadDays`, but « at once » (`0`) is refused: a series is invited 1 to 365 days ahead. */
export function validSeriesLeadDays(value: unknown): number | null {
  const days = validLeadDays(value);
  return days !== null && days >= SERIES_LEAD_DAYS_MIN ? days : null;
}

/** Same wall-clock time `leadDays` days before `startsAt`. */
export function inviteAt(startsAt: string, leadDays: number): string {
  return `${addDays(startsAt.slice(0, 10), -leadDays)}${startsAt.slice(10)}`;
}

const MINUTE_MS = 60_000;

/** Midpoint in local time, floored to the minute; `null` under 24 h. */
export function reminderAt(
  launchedAt: string,
  startsAt: string,
): string | null {
  // Both local times are read as UTC: the midpoint is a local one.
  const from = new Date(`${launchedAt}:00Z`).getTime();
  const to = new Date(`${startsAt}:00Z`).getTime();
  if ((to - from) / MINUTE_MS < REMINDER_MIN_INTERVAL_MINUTES) return null;
  const middle = Math.floor((from + to) / 2 / MINUTE_MS) * MINUTE_MS;
  return new Date(middle).toISOString().slice(0, 16);
}

/** Invitation of an event just created, not launched. */
export function plannedInvitation(
  startsAt: string,
  leadDays: number = INVITE_LEAD_DAYS.default,
  mode: InviteesMode = 'team',
): EventInvitationDto {
  return {
    leadDays,
    inviteAt: inviteAt(startsAt, leadDays),
    launchedAt: null,
    reminderAt: null,
    reminderSentAt: null,
    mode,
    frozenAt: null,
  };
}

export interface AttendancePersonDto {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
}
export interface AttendancePlayerDto extends AttendancePersonDto {
  /** « Autre » events only: the teams of the event the account plays in. */
  readonly teamIds?: readonly string[];
}
export interface AttendanceInviteeDto extends AttendancePlayerDto {
  /** « Autre » events only: the invited roles the account holds. */
  readonly roles?: readonly InvitableRole[];
  readonly status: AttendanceStatus | null;
  /** Served to the team coaches only. */
  readonly setByCoach?: boolean;
}
export interface AttendanceAnswerDto extends AttendancePersonDto {
  readonly self: boolean;
  readonly status: AttendanceStatus | null;
  readonly canAnswer: boolean;
}
export interface EventAttendanceDto {
  readonly invitation: EventInvitationDto;
  readonly invitees: readonly AttendanceInviteeDto[];
  readonly answers: readonly AttendanceAnswerDto[];
  /** Team coaches only: the players that can be invited. */
  readonly coach: {
    readonly teamPlayers: readonly AttendancePlayerDto[];
    /** Set when the caller manages some teams of an « Autre » event only. */
    readonly managedTeamIds?: readonly string[];
  } | null;
}
export interface EventAttendanceSummaryDto {
  /** The caller has the Présences tab. */
  readonly tab: boolean;
  /** The caller and the children they answer for, when invited and the caller has the tab. */
  readonly answers: readonly {
    readonly userId: string;
    /** First name of a child the caller answers for; `null` for the caller themselves. */
    readonly childFirstName: string | null;
    readonly status: AttendanceStatus | null;
    readonly canAnswer: boolean;
  }[];
  /** Editors only: launched (started included), at least one state. */
  readonly hasStatuses: boolean;
}
export interface AttendanceResponse {
  readonly attendance: EventAttendanceDto;
  readonly summary: EventAttendanceSummaryDto | null;
}

/**
 * `to-answer` as soon as one answer the caller can give is missing; else the
 * common status; else `null`.
 */
export function attendanceStatus(
  summary: EventAttendanceSummaryDto | null,
): 'to-answer' | AttendanceStatus | null {
  if (summary === null) return null;
  if (summary.answers.some((a) => a.canAnswer && a.status === null)) {
    return 'to-answer';
  }
  const first = summary.answers[0]?.status ?? null;
  return first !== null && summary.answers.every((a) => a.status === first)
    ? first
    : null;
}

export interface AttendanceAnswerRequest {
  readonly userId: string;
  readonly status: AttendanceStatus;
}

function asRecord(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

function asStatus(value: unknown): AttendanceStatus | null {
  return ATTENDANCE_STATUSES.find((s) => s === value) ?? null;
}

export function parseAttendanceAnswer(
  body: unknown,
): AttendanceAnswerRequest | null {
  const record = asRecord(body);
  const status = asStatus(record?.['status']);
  const userId = record?.['userId'];
  return typeof userId === 'string' && userId !== '' && status !== null
    ? { userId, status }
    : null;
}

export function parseCoachStatus(
  body: unknown,
): { readonly status: AttendanceStatus | null } | null {
  const record = asRecord(body);
  if (record === null || !('status' in record)) return null;
  if (record['status'] === null) return { status: null };
  const status = asStatus(record['status']);
  return status === null ? null : { status };
}

export interface InviteesRequest {
  readonly mode: InviteesMode;
  readonly inviteeIds: readonly string[];
}

/**
 * `inviteeIds` deduplicated, emptied in `team` mode; `null` when invalid or
 * over `MAX_INVITEES`.
 */
export function parseInviteesRequest(body: unknown): InviteesRequest | null {
  const record = asRecord(body);
  const mode = INVITEES_MODES.find((m) => m === record?.['mode']);
  if (mode === undefined) return null;
  if (mode === 'team') return { mode, inviteeIds: [] };
  const ids = record?.['inviteeIds'];
  if (
    !Array.isArray(ids) ||
    !ids.every((id) => typeof id === 'string' && id !== '')
  ) {
    return null;
  }
  const unique = [...new Set(ids as string[])];
  return unique.length > MAX_INVITEES ? null : { mode, inviteeIds: unique };
}

export interface AttendanceCountsDto {
  readonly counted: number;
  readonly present: number;
  readonly absent: number;
  readonly unanswered: number;
}

/** Rounded percentage of presences; `null` without a counted event. */
export function attendanceRate(c: AttendanceCountsDto): number | null {
  return c.counted === 0 ? null : Math.round((c.present / c.counted) * 100);
}

export interface AttendanceRateRowDto extends AttendancePersonDto {
  readonly training: AttendanceCountsDto;
  readonly match: AttendanceCountsDto;
}
export interface AttendanceRateTeamDto {
  readonly team: NamedRefDto;
  readonly trainings: number;
  readonly matches: number;
  readonly rows: readonly AttendanceRateRowDto[];
}
export interface AttendanceRatesResponse {
  readonly teams: readonly AttendanceRateTeamDto[];
}

/** Most recent 1 September on or before `today` (`YYYY-MM-DD`). */
export function seasonStart(today: string): string {
  const year = Number(today.slice(0, 4));
  return `${today.slice(5, 7) >= '09' ? year : year - 1}-09-01`;
}
