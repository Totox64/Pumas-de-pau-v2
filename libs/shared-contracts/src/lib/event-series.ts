import { addDays } from './club-time';
import type { TrainingEventInput } from './events';

/**
 * Weekly training series (DF-016, DT-053): each session is a real `events` row
 * sharing a `seriesId`; the checked days and the end date only serve at
 * creation and are never stored. Pure helpers, shared by the dialog (live
 * counter) and the API (writing). Local dates, no timezone (DT-034).
 */

/** Latest end date of a series, in days after its start date. */
export const SERIES_MAX_DAYS = 366;

/** Latest allowed end date of a series starting on `startDate`. */
export function seriesUntilMax(startDate: string): string {
  return addDays(startDate, SERIES_MAX_DAYS);
}

function utcMs(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Signed number of days from `from` to `to` (`YYYY-MM-DD`). */
export function dayOffset(from: string, to: string): number {
  return (utcMs(to) - utcMs(from)) / 86_400_000;
}

/** Weekday of a `YYYY-MM-DD` date, like `getUTCDay()`: 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: string): number {
  return new Date(utcMs(date)).getUTCDay();
}

/**
 * Sorted dates from `startDate` to `until` (both included) falling on a checked
 * weekday, coded like `getUTCDay()`: 0 = Sunday … 6 = Saturday.
 */
export function seriesDates(
  startDate: string,
  until: string,
  weekdays: readonly number[],
): string[] {
  const dates: string[] = [];
  const checked = new Set(weekdays);
  if (checked.size === 0) return dates;
  for (let date = startDate; date <= until; date = addDays(date, 1)) {
    if (checked.has(weekdayOf(date))) dates.push(date);
  }
  return dates;
}

export interface SeriesOccurrence {
  readonly startsAt: string;
  readonly endsAt: string;
  readonly meetingAt: string | null;
}

/**
 * The sessions of a series: same times on each date, an end or a meeting on
 * another day than the start keeping its gap in days.
 */
export function seriesOccurrences(
  times: SeriesOccurrence,
  until: string,
  weekdays: readonly number[],
): SeriesOccurrence[] {
  const startDate = times.startsAt.slice(0, 10);
  const shifted = (date: string, moment: string): string => {
    const gap = dayOffset(startDate, moment.slice(0, 10));
    return `${addDays(date, gap)}${moment.slice(10)}`;
  };
  return seriesDates(startDate, until, weekdays).map((date) => ({
    startsAt: shifted(date, times.startsAt),
    endsAt: shifted(date, times.endsAt),
    meetingAt: times.meetingAt === null ? null : shifted(date, times.meetingAt),
  }));
}

/** Body of `POST /events/series`: a training, the checked days and the end date. */
export interface EventSeriesInput extends TrainingEventInput {
  readonly weekdays: readonly number[];
  /** `YYYY-MM-DD`, at most `seriesUntilMax` of the start date. */
  readonly until: string;
}

/** Sessions a "this one and the following" action applies to. */
export interface FollowingSessionsDto {
  readonly count: number;
  readonly firstStartsAt: string;
  readonly lastStartsAt: string;
  /** A launched upcoming session holds at least one state (reset choice). */
  readonly hasStatuses: boolean;
}

/** A created series. */
export interface EventSeriesDto {
  readonly seriesId: string;
  readonly count: number;
  readonly firstStartsAt: string;
  readonly lastStartsAt: string;
}
