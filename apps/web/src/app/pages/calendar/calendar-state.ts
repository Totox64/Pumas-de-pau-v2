import {
  addMonths,
  dateOf,
  monthOf,
  publicCalendarMonths,
  type PublicEventDto,
} from '@pumas/shared-contracts';

/** Team filter: a team name, or `null` for all teams. */
export type TeamFilter = string | null;

export const ALL_TEAMS: TeamFilter = null;

/** Above this many events in a day cell, the cell shows "+N" instead. */
export const DAY_OVERFLOW_THRESHOLD = 3;

/** Distinct team names sorted in French, keeping a selected absent team. */
export function teamOptions(
  events: readonly PublicEventDto[],
  selected: TeamFilter,
): readonly string[] {
  const names = new Set(events.map((e) => e.teamName));
  if (selected !== null) names.add(selected);
  return [...names].sort((a, b) => a.localeCompare(b, 'fr'));
}

export function filterByTeam(
  events: readonly PublicEventDto[],
  selected: TeamFilter,
): readonly PublicEventDto[] {
  if (selected === ALL_TEAMS) return events;
  return events.filter((e) => e.teamName === selected);
}

/** Events keyed by start date: an event stays on its start day. */
export function eventsByDate(
  events: readonly PublicEventDto[],
): ReadonlyMap<string, readonly PublicEventDto[]> {
  const byDate = new Map<string, PublicEventDto[]>();
  for (const event of events) {
    const date = dateOf(event.startsAt);
    const bucket = byDate.get(date);
    if (bucket) bucket.push(event);
    else byDate.set(date, [event]);
  }
  return byDate;
}

export function visibleInCell(events: readonly PublicEventDto[]): {
  shown: readonly PublicEventDto[];
  more: number;
} {
  if (events.length <= DAY_OVERFLOW_THRESHOLD) {
    return { shown: events, more: 0 };
  }
  const shownCount = DAY_OVERFLOW_THRESHOLD - 1;
  return {
    shown: events.slice(0, shownCount),
    more: events.length - shownCount,
  };
}

/** Today when it is in the month, else the first day with an event. */
export function defaultSelectedDay(
  month: string,
  today: string,
  dates: readonly string[],
): string | null {
  if (monthOf(today) === month) return today;
  const inMonth = dates.filter((d) => monthOf(d) === month).sort();
  return inMonth[0] ?? null;
}

export function monthNavigation(
  month: string,
  today: string,
): { previous: string | null; next: string | null; isCurrent: boolean } {
  const { first, last } = publicCalendarMonths(today);
  return {
    previous: month > first ? addMonths(month, -1) : null,
    next: month < last ? addMonths(month, 1) : null,
    isCurrent: month === first,
  };
}
