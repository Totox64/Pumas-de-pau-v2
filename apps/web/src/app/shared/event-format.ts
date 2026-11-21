import type { PublicEventDto } from '@pumas/shared-contracts';

export function timeRange(startsAt: string, endsAt: string): string {
  return `${startsAt.slice(11, 16)} – ${endsAt.slice(11, 16)}`;
}

export function showTeam(event: PublicEventDto): boolean {
  return !event.title.includes(event.teamName);
}
