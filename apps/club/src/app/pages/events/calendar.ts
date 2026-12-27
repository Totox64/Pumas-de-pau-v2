import { addDays, typeLabel, type EventType } from '@pumas/shared-contracts';

/**
 * Club-only helpers of the Events screen (windows and labels). Same
 * conventions as the shared calendar helpers: club-time strings, `Date.UTC`
 * arithmetic, no browser time zone.
 */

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

export function addMinutes(dt: string, minutes: number): string {
  const { y, m, d } = parts(dt);
  const x = new Date(
    Date.UTC(y, m - 1, d, Number(dt.slice(11, 13)), Number(dt.slice(14, 16))) +
      minutes * 60_000,
  );
  return `${toDate(x.getTime())}T${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`;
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

export function typeLabelShort(type: EventType): string {
  return type === 'entrainement' ? 'Entraîn.' : typeLabel(type);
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
