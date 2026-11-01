import {
  formatDayFull,
  formatDayLong,
  type PublicEventDto,
} from '@pumas/shared-contracts';

/** "1 décembre" → "1er décembre"; 11 and 21 have no word boundary before 1. */
const withFirstOrdinal = (label: string): string =>
  label.replace(/\b1 /, '1er ');

/** "Mardi 1er décembre". */
export function dayTitle(date: string): string {
  return withFirstOrdinal(formatDayLong(date));
}

/** "mardi 1er décembre 2026", for use inside a sentence. */
export function dayPhrase(date: string): string {
  const label = withFirstOrdinal(formatDayFull(date));
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export function timeRange(startsAt: string, endsAt: string): string {
  return `${startsAt.slice(11, 16)} – ${endsAt.slice(11, 16)}`;
}

export function showTeam(event: PublicEventDto): boolean {
  return !event.title.includes(event.teamName);
}
