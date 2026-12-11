import { FOLLOWED_CHAMPIONSHIPS_MAX } from '@pumas/shared-contracts';
import { loadRoster, readTeamPage } from './matching';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
} from './stats-repository';
import { WbscError, type TeamPageRef } from './wbsc-client';
import type { TeamPage } from './wbsc-parsers';

export type FollowOutcome =
  | {
      readonly outcome: 'ok';
      readonly championship: FollowedChampionshipRecord;
    }
  | {
      readonly outcome:
        | 'limit-reached'
        | 'already-followed'
        | 'not-a-team-page'
        | 'unreachable';
    };

/**
 * A team starts following the championship of a site team page: at most
 * `FOLLOWED_CHAMPIONSHIPS_MAX` per team, each `(event, site team)` once
 * (both checked before calling the site; the database settles a concurrent
 * duplicate). The page read (always the `fr` one) names the championship,
 * then becomes the roster copy and the automatic matching runs on it, with
 * no second site call. `not-a-team-page`: the site answered, but not with a
 * team page.
 */
export async function followChampionship(
  db: D1Database,
  teamId: string,
  ref: TeamPageRef,
  now: Date,
): Promise<FollowOutcome> {
  const repo = new StatsRepository(db);
  const followed = await repo.ofTeam(teamId);
  if (followed.length >= FOLLOWED_CHAMPIONSHIPS_MAX) {
    return { outcome: 'limit-reached' };
  }
  if (
    followed.some(
      (f) => f.eventSlug === ref.eventSlug && f.wbscTeamId === ref.wbscTeamId,
    )
  ) {
    return { outcome: 'already-followed' };
  }

  let page: TeamPage;
  try {
    page = await readTeamPage(ref);
  } catch (err) {
    if (!(err instanceof WbscError)) throw err;
    return {
      outcome:
        err.failure === 'unreachable' ? 'unreachable' : 'not-a-team-page',
    };
  }

  const championship: FollowedChampionshipRecord = {
    id: crypto.randomUUID(),
    teamId,
    eventSlug: ref.eventSlug,
    wbscTeamId: ref.wbscTeamId,
    name: page.championshipName,
    siteTeamName: page.teamName,
    season: page.season,
    fedId: page.fedId,
    eventId: page.eventId,
    level: page.level,
    createdAt: now.toISOString(),
  };
  if ((await repo.insertChampionship(championship)) === 'duplicate') {
    return { outcome: 'already-followed' };
  }
  await loadRoster(db, championship, now, page);
  return { outcome: 'ok', championship };
}
