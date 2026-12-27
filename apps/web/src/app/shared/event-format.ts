import { publicTeamNames, type PublicEventDto } from '@pumas/shared-contracts';

export function timeRange(startsAt: string, endsAt: string): string {
  return `${startsAt.slice(11, 16)} – ${endsAt.slice(11, 16)}`;
}

/**
 * The team line is written unless the label already names the team; always on
 * an « Autre » event, which has a free title, unless it has no team.
 */
export function showTeam(event: PublicEventDto): boolean {
  return event.type === 'autre'
    ? publicTeamNames(event).length > 0
    : !event.title.includes(event.teamName);
}
