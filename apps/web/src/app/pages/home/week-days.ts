import { addDays, type PublicEventDto } from '@pumas/shared-contracts';

export interface DayGroup {
  readonly date: string;
  readonly dayNumber: string;
  readonly label: string;
  readonly month: string;
  readonly isToday: boolean;
  readonly events: readonly PublicEventDto[];
}

// Formatting always happens in UTC on a `Date.UTC` of the club date, never in
// the device time zone.
function utcFormatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options });
}

const WEEKDAY = utcFormatter({ weekday: 'long' });
const MONTH = utcFormatter({ month: 'long' });

function toUtcDate(date: string): Date {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function dayLabel(date: string, today: string): string {
  if (date === today) return "Aujourd'hui";
  if (date === addDays(today, 1)) return 'Demain';
  return capitalize(WEEKDAY.format(toUtcDate(date)));
}

export function groupByDay(
  events: readonly PublicEventDto[],
  today: string,
): readonly DayGroup[] {
  const byDate = new Map<string, PublicEventDto[]>();
  for (const event of events) {
    const date = event.startsAt.slice(0, 10);
    const bucket = byDate.get(date);
    if (bucket) bucket.push(event);
    else byDate.set(date, [event]);
  }
  return [...byDate].map(([date, dayEvents]) => ({
    date,
    dayNumber: String(Number(date.slice(8, 10))),
    label: dayLabel(date, today),
    month: MONTH.format(toUtcDate(date)),
    isToday: date === today,
    events: dayEvents,
  }));
}

export function timeRange(startsAt: string, endsAt: string): string {
  return `${startsAt.slice(11, 16)} – ${endsAt.slice(11, 16)}`;
}

export function formatPeriod(from: string, to: string): string {
  const start = toUtcDate(from);
  const end = toUtcDate(to);
  const startDay = String(start.getUTCDate());
  const endDay = String(end.getUTCDate());
  const startMonth = MONTH.format(start);
  const endMonth = MONTH.format(end);
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return `${startDay} – ${endDay} ${endMonth}`;
  }
  return `${startDay} ${startMonth} – ${endDay} ${endMonth}`;
}

export function showTeam(event: PublicEventDto): boolean {
  return !event.title.includes(event.teamName);
}
