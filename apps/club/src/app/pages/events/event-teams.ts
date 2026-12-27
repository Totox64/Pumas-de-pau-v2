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
