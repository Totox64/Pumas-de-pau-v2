import { STAT_FAMILIES } from '@pumas/shared-contracts';
import { StatsRepository } from '../stats-repository';
import {
  careerUrl,
  eventStatsUrl,
  gameLogsUrl,
  playerPageUrl,
  teamPageUrl,
} from '../wbsc-client';
import { fixture } from './fake-wbsc';

/** Test-only: one followed championship of the fixtures (`fixtures/README.md`). */
export interface SiteFixture {
  readonly sport: 'baseball' | 'softball';
  readonly eventSlug: string;
  readonly wbscTeamId: string;
  readonly name: string;
  /** Row of the fixture player page, and the ids it carries. */
  readonly siteRowId: string;
  readonly globalPlayerId: string;
  readonly fedId: string;
  readonly eventId: string;
  readonly level: string;
}

export const BASEBALL: SiteFixture = {
  sport: 'baseball',
  eventSlug: '2026-nouvelle-aquitaine-championnat-r1-baseball',
  wbscTeamId: '42023',
  name: 'Nouvelle-Aquitaine Championnat R1 Baseball 2026',
  siteRowId: '309671',
  globalPlayerId: '4318207',
  fedId: '14',
  eventId: '3499',
  level: 'FRA-CHAMP-LIGUE',
};

export const SOFTBALL: SiteFixture = {
  sport: 'softball',
  eventSlug: '2026-nouvelle-aquitaine-championnat-r1-feminin-softball',
  wbscTeamId: '42019',
  name: 'Nouvelle-Aquitaine Championnat R1 Féminin Softball 2026',
  siteRowId: '308173',
  globalPlayerId: '527394',
  fedId: '14',
  eventId: '3496',
  level: 'FRA-CHAMP-LIGUE',
};

/** `fakeWbsc` route key of an address. */
export const routeOf = (url: URL) => url.pathname + url.search;

/** `fakeWbsc` routes serving a sport's fixtures where the API reads them. */
export function siteRoutes(s: SiteFixture): Record<string, string> {
  const routes: Record<string, string> = {
    [routeOf(teamPageUrl(s))]: fixture(`team-${s.sport}.html`),
    [routeOf(playerPageUrl(s, s.siteRowId))]: fixture(`player-${s.sport}.html`),
    [routeOf(careerUrl(s.globalPlayerId, s.fedId, s.level))]: fixture(
      `career-${s.sport}.json`,
    ),
    [routeOf(gameLogsUrl(s.globalPlayerId, s.fedId, s.eventId))]: fixture(
      `game-logs-${s.sport}.json`,
    ),
  };
  for (const family of STAT_FAMILIES) {
    for (const section of ['players', 'teams'] as const) {
      routes[routeOf(eventStatsUrl(s.eventSlug, section, family))] = fixture(
        `event-${section}-${family}-${s.sport}.json`,
      );
    }
  }
  return routes;
}

/** Follows `s` for `teamId` as championship `id`, site ids not read yet. */
export async function followFixture(
  db: D1Database,
  id: string,
  teamId: string,
  s: SiteFixture,
  overrides: { season?: string; createdAt?: string; eventSlug?: string } = {},
): Promise<void> {
  await new StatsRepository(db).insertChampionship({
    id,
    teamId,
    eventSlug: overrides.eventSlug ?? s.eventSlug,
    wbscTeamId: s.wbscTeamId,
    name: s.name,
    siteTeamName: 'Pumas de Pau',
    season: overrides.season ?? '2026',
    fedId: null,
    eventId: null,
    level: null,
    createdAt: overrides.createdAt ?? '2026-01-01T00:00:00.000Z',
  });
}

/** Links a site row to an account (as the automatic pass would). */
export async function linkFixtureRow(
  db: D1Database,
  championshipId: string,
  siteRowId: string,
  userId: string,
  globalPlayerId: string | null = null,
): Promise<void> {
  await new StatsRepository(db).insertMatches([
    {
      championshipId,
      siteRowId,
      userId,
      origin: 'auto',
      siteFirstName: 'Site',
      siteLastName: 'Ligne',
      birthYear: null,
      globalPlayerId,
    },
  ]);
}
