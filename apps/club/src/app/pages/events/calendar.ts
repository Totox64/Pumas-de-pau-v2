import { addDays, type EventType } from '@pumas/shared-contracts';

/**
 * **Pure** helpers of the Events screen. Event dates are local-time strings
 * without a time zone (`YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`, `events.ts`
 * contract): all arithmetic goes through `Date.UTC` on numeric components and
 * all formatting through `Intl` with `timeZone: 'UTC'`, so the browser's time
 * zone and daylight saving time never apply. "Today" is the club date
 * (`clubToday`, shared contracts), never read here.
 */

export const WEEKDAYS_LONG = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
] as const;
export const WEEKDAYS_SHORT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;

const pad = (n: number): string => String(n).padStart(2, '0');

function parts(date: string): { y: number; m: number; d: number } {
  return {
    y: Number(date.slice(0, 4)),
    m: Number(date.slice(5, 7)),
    d: Number(date.slice(8, 10)),
  };
}

function toDate(utcMs: number): string {
  const x = new Date(utcMs);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}

function toUtc(date: string): number {
  const { y, m, d } = parts(date);
  return Date.UTC(y, m - 1, d);
}

export const dateOf = (dt: string): string => dt.slice(0, 10);
export const timeOf = (dt: string): string => dt.slice(11, 16);
export const monthOf = (date: string): string => date.slice(0, 7);

export function addMonths(month: string, delta: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + delta;
  const x = new Date(Date.UTC(y, m, 1));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}`;
}

export function addMinutes(dt: string, minutes: number): string {
  const { y, m, d } = parts(dt);
  const x = new Date(
    Date.UTC(y, m - 1, d, Number(dt.slice(11, 13)), Number(dt.slice(14, 16))) +
      minutes * 60_000,
  );
  return `${toDate(x.getTime())}T${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`;
}

export function monthBounds(month: string): { from: string; to: string } {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return { from: `${month}-01`, to: toDate(Date.UTC(y, m, 0)) };
}

/** Grid cells (Monday first, full weeks): 28, 35 or 42. */
export function monthCells(
  month: string,
): readonly { date: string; inMonth: boolean }[] {
  const { from, to } = monthBounds(month);
  const firstDow = (new Date(toUtc(from)).getUTCDay() + 6) % 7; // Monday = 0
  const lastDow = (new Date(toUtc(to)).getUTCDay() + 6) % 7;
  const start = addDays(from, -firstDow);
  const end = addDays(to, 6 - lastDow);
  const cells: { date: string; inMonth: boolean }[] = [];
  for (let d = start; d <= end; d = addDays(d, 1))
    cells.push({ date: d, inMonth: monthOf(d) === month });
  return cells;
}

/** Same day N years later/earlier; 29 February slides to 1 March (`Date.UTC` normalisation). */
function shiftYears(date: string, delta: number): string {
  const { y, m, d } = parts(date);
  return toDate(Date.UTC(y + delta, m - 1, d));
}

export function upcomingWindow(today: string): { from: string; to: string } {
  return { from: today, to: shiftYears(today, 1) };
}

export function pastWindow(today: string): { from: string; to: string } {
  return { from: shiftYears(today, -1), to: addDays(today, -1) };
}

export function groupByDay<T>(
  items: readonly T[],
  dateOfItem: (item: T) => string,
): readonly { date: string; events: readonly T[] }[] {
  const groups: { date: string; events: T[] }[] = [];
  for (const item of items) {
    const date = dateOfItem(item);
    const last = groups[groups.length - 1];
    if (last && last.date === date) last.events.push(item);
    else groups.push({ date, events: [item] });
  }
  return groups;
}

export function typeLabelShort(type: EventType): string {
  return type === 'match' ? 'Match' : 'Entraîn.';
}

const capitalize = (s: string): string =>
  s.charAt(0).toUpperCase() + s.slice(1);

function fmt(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    ...options,
  }).format(new Date(toUtc(date)));
}

/** "Lundi 21 septembre". */
export function formatDayLong(date: string): string {
  return capitalize(
    fmt(date, { weekday: 'long', day: 'numeric', month: 'long' }),
  );
}

/** "Lun. 21 sept.". */
export function formatDayShort(date: string): string {
  return capitalize(
    fmt(date, { weekday: 'short', day: 'numeric', month: 'short' }),
  );
}

/** "mer. 2 sept. 2026". */
export function formatDayShortYear(date: string): string {
  return fmt(date, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** "13 janvier". */
export function formatDayMonth(date: string): string {
  return fmt(date, { day: 'numeric', month: 'long' });
}

/** "30 juin 2027". */
export function formatDayMonthYear(date: string): string {
  return fmt(date, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "du 13 janvier au 30 juin 2027"; both years when they differ. */
export function formatDayRange(first: string, last: string): string {
  const from =
    first.slice(0, 4) === last.slice(0, 4)
      ? formatDayMonth(first)
      : formatDayMonthYear(first);
  return `du ${from} au ${formatDayMonthYear(last)}`;
}

/** "Samedi 26 septembre 2026". */
export function formatDayFull(date: string): string {
  return capitalize(
    fmt(date, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  );
}

/** "septembre". */
export function formatMonthName(month: string): string {
  return fmt(`${month}-01`, { month: 'long' });
}

/** { name: "Septembre", year: "2026" }. */
export function formatMonthTitle(month: string): {
  name: string;
  year: string;
} {
  return { name: capitalize(formatMonthName(month)), year: month.slice(0, 4) };
}
