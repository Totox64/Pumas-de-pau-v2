import type { EventDto } from '@pumas/shared-contracts';

/** Team names of an event; an « Autre » event carries its own. */
export function eventTeamNames(
  event: EventDto,
  teamName: (id: string) => string,
): string {
  return event.type === 'autre'
    ? event.teams.map((team) => team.name).join(', ')
    : teamName(event.teamId);
}

/** Team column of a list row: past one team, their number; `''` without a team. */
export function eventTeamColumn(
  event: EventDto,
  teamName: (id: string) => string,
): string {
  return event.type === 'autre' && event.teams.length > 1
    ? `${event.teams.length} équipes`
    : eventTeamNames(event, teamName);
}

/**
 * Line naming the teams of an « Autre » event under its title, from `min`
 * teams; `''` otherwise (the label of a match or a training names its team).
 */
export function otherTeamsLine(event: EventDto, min = 1): string {
  return event.type === 'autre' && event.teams.length >= min
    ? eventTeamNames(event, String)
    : '';
}
