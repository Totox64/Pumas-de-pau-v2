import {
  addMonths,
  monthOf,
  publicCalendarMonths,
  publicTeamNames,
  type PublicEventDto,
} from '@pumas/shared-contracts';

/** Team filter: a team name, or `null` for all teams. */
export type TeamFilter = string | null;

export const ALL_TEAMS: TeamFilter = null;

/** Distinct team names sorted in French, keeping a selected absent team. */
export function teamOptions(
  events: readonly PublicEventDto[],
  selected: TeamFilter,
): readonly string[] {
  const names = new Set(events.flatMap((e) => publicTeamNames(e)));
  if (selected !== null) names.add(selected);
  return [...names].sort((a, b) => a.localeCompare(b, 'fr'));
}

export function filterByTeam(
  events: readonly PublicEventDto[],
  selected: TeamFilter,
): readonly PublicEventDto[] {
  if (selected === ALL_TEAMS) return events;
  return events.filter((e) => publicTeamNames(e).includes(selected));
}

/** Today when it is in the month, else the first day with an event, else the 1st. */
export function defaultSelectedDay(
  month: string,
  today: string,
  dates: readonly string[],
): string {
  if (monthOf(today) === month) return today;
  const inMonth = dates.filter((d) => monthOf(d) === month).sort();
  return inMonth[0] ?? `${month}-01`;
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
