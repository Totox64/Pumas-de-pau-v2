/**
 * Contract of `GET /public/events` (DT-051, DF-014, DF-015): the club's public
 * events of the week shown on the showcase home page (default window) or of a
 * whole month for the showcase calendar (`month=`). Anonymous projection:
 * exactly the fields of `PublicEventDto`, nothing else (no team id, role,
 * notes, meeting time, officials or private flag). Private events are never
 * served.
 */

import { addMonths, monthBounds, monthOf } from './calendar';
import { addDays } from './club-time';
import type { EventType } from './events';

/** Length of the showcase window, today included. */
export const PUBLIC_EVENTS_WINDOW_DAYS = 7;

export interface PublicEventDto {
  readonly id: string;
  readonly type: EventType;
  readonly title: string;
  readonly teamName: string;
  /**
   * « Autre » events only: the team names, empty without a team (`teamName`
   * joins them with commas). Invited roles are never served.
   */
  readonly teamNames?: readonly string[];
  /** `YYYY-MM-DDTHH:mm`, club time. */
  readonly startsAt: string;
  /** `YYYY-MM-DDTHH:mm`, club time. */
  readonly endsAt: string;
  readonly location: string | null;
}

/** Team names of a public event, whatever its type. */
export function publicTeamNames(
  event: Pick<PublicEventDto, 'teamName' | 'teamNames'>,
): readonly string[] {
  return event.teamNames ?? [event.teamName];
}

export interface PublicEventsResponse {
  readonly events: readonly PublicEventDto[];
  /** Window start, `YYYY-MM-DDTHH:mm` club time. */
  readonly from: string;
  /** Window end, `YYYY-MM-DDTHH:mm` club time. */
  readonly to: string;
}

/** From the start of today to the end of the 7th day (club time). */
export function publicEventsWindow(now: string): { from: string; to: string } {
  const today = now.slice(0, 10);
  return {
    from: `${today}T00:00`,
    to: `${addDays(today, PUBLIC_EVENTS_WINDOW_DAYS - 1)}T23:59`,
  };
}

/** How many months ahead of the current one the public calendar reaches. */
export const PUBLIC_CALENDAR_MONTHS_AHEAD = 12;

/** Navigable months (`YYYY-MM`): the current month up to 12 months ahead. */
export function publicCalendarMonths(today: string): {
  first: string;
  last: string;
} {
  const first = monthOf(today);
  return { first, last: addMonths(first, PUBLIC_CALENDAR_MONTHS_AHEAD) };
}

/** From the start of the first day to the end of the last day of a month. */
export function publicMonthWindow(month: string): { from: string; to: string } {
  const { from, to } = monthBounds(month);
  return { from: `${from}T00:00`, to: `${to}T23:59` };
}

/**
 * Validates the `month` query parameter: `undefined` when absent, `null` when
 * malformed or outside the navigable months, the month otherwise.
 */
export function parsePublicMonth(
  raw: string | undefined,
  today: string,
): string | null | undefined {
  if (raw === undefined) return undefined;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) return null;
  const { first, last } = publicCalendarMonths(today);
  return raw >= first && raw <= last ? raw : null;
}
