import type { ChampionshipRefDto } from '@pumas/shared-contracts';
import type { FollowedChampionshipRecord } from './stats-repository';

/** What the pages show of a followed championship. */
export const championshipRef = (
  c: FollowedChampionshipRecord,
): ChampionshipRefDto => ({ id: c.id, name: c.name, season: c.season });

/** Sort by last name, then first name (French collation). */
export const byName =
  <T>(name: (item: T) => { firstName: string; lastName: string }) =>
  (a: T, b: T) =>
    name(a).lastName.localeCompare(name(b).lastName, 'fr') ||
    name(a).firstName.localeCompare(name(b).firstName, 'fr');
