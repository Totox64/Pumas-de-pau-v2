import { CLUB_TIME_ZONE } from '@pumas/shared-contracts';

const POST_DATE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: CLUB_TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatPostDate(iso: string): string {
  return POST_DATE.format(new Date(iso));
}
