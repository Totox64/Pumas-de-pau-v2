import { Hono, type Context } from 'hono';
import {
  PLAYER_STATS_ERROR_CODES,
  hasRole,
  parseLinkSiteRow,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { requireAuth } from '../middleware/auth';
import { noStore } from '../http/no-store';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { isTeamCoach } from '../evenements/scope';
import { TeamRepository } from '../referentiel/teams';
import { linkRow, loadMatching, unlinkRow } from '../federation-stats/matching';
import { loadPlayerStats } from '../federation-stats/player-page';
import {
  canSeePlayer,
  canSeeTeam,
  loadStatsAccess,
  statsDestinations,
} from '../federation-stats/stats-access';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
} from '../federation-stats/stats-repository';
import { championshipRef } from '../federation-stats/stats-mappers';
import { loadTeamStats } from '../federation-stats/team-page';

const ERRORS = PLAYER_STATS_ERROR_CODES;
const SITE_ROW_ID = /^\d{1,12}$/;
const MATCHING_PATH =
  '/stats/equipes/:teamId/championnats/:championshipId/rapprochements';

/**
 * Stats pages of the members (any signed-in account; what each one reads is
 * decided by `stats-access`, DT-006). The access check always comes before
 * any read of the federation site; an unknown and a hidden page get the same
 * 404. Every answer, errors included, is `no-store`.
 */
export const statsRoute = new Hono<AppEnv>()
  .use('/stats/*', noStore)
  .get('/stats/destinations', requireAuth, async (c) => {
    const session = c.get('session');
    const access = await loadStatsAccess(c.env.DB, session);
    return c.json(
      { destinations: await statsDestinations(c.env.DB, session, access) },
      200,
    );
  })
  .get('/stats/joueurs/:userId', requireAuth, async (c) => {
    const db = c.env.DB;
    const access = await loadStatsAccess(db, c.get('session'));
    const now = new Date();
    const userId = c.req.param('userId');
    const user = (await canSeePlayer(db, access, userId, now))
      ? await new UserRepository(db).findById(userId)
      : null;
    if (!user) {
      return error(c, 404, ERRORS.NOT_FOUND, 'Joueur introuvable.');
    }
    const stats = await loadPlayerStats(
      db,
      user,
      {
        championshipId: c.req.query('championnat'),
        level: c.req.query('niveau'),
      },
      now,
    );
    return c.json(stats, 200);
  })
  .get('/stats/equipes/:teamId', requireAuth, async (c) => {
    const db = c.env.DB;
    const access = await loadStatsAccess(db, c.get('session'));
    const teamId = c.req.param('teamId');
    const team = canSeeTeam(access, teamId)
      ? await new TeamRepository(db).findById(teamId)
      : null;
    if (!team) {
      return error(c, 404, ERRORS.NOT_FOUND, 'Équipe introuvable.');
    }
    const stats = await loadTeamStats(
      db,
      access,
      { id: team.id, name: team.name },
      c.req.query('championnat'),
      new Date(),
    );
    return c.json(stats, 200);
  })
  .get('/stats/equipes/:teamId/championnats', requireAuth, async (c) => {
    const db = c.env.DB;
    const access = await loadStatsAccess(db, c.get('session'));
    const teamId = c.req.param('teamId');
    if (
      !canSeeTeam(access, teamId) ||
      !(await new TeamRepository(db).findById(teamId))
    ) {
      return error(c, 404, ERRORS.NOT_FOUND, 'Équipe introuvable.');
    }
    const championships = await new StatsRepository(db).ofTeam(teamId);
    return c.json({ championships: championships.map(championshipRef) }, 200);
  })
  .get(MATCHING_PATH, requireAuth, async (c) => {
    const scope = await matchingScope(c);
    if (scope instanceof Response) return scope;
    return matchingAnswer(c, scope);
  })
  .put(`${MATCHING_PATH}/:siteRowId`, requireAuth, async (c) => {
    const scope = await matchingScope(c);
    if (scope instanceof Response) return scope;
    const siteRowId = c.req.param('siteRowId');
    const input = parseLinkSiteRow(await readJson(c));
    if (!SITE_ROW_ID.test(siteRowId) || !input) {
      return error(c, 400, ERRORS.VALIDATION_ERROR, INVALID_REQUEST);
    }
    const outcome = await linkRow(
      c.env.DB,
      scope.championship,
      siteRowId,
      input.userId,
      new Date(),
    );
    switch (outcome) {
      case 'unavailable':
        return upstreamUnavailable(c);
      case 'row-not-found':
        return error(c, 404, ERRORS.NOT_FOUND, 'Ligne introuvable.');
      case 'not-a-player':
        return error(
          c,
          400,
          ERRORS.VALIDATION_ERROR,
          "Ce compte n'est pas joueur de l'équipe.",
        );
      case 'conflict':
        return error(c, 409, ERRORS.CONFLICT, 'Rapprochement déjà fait.');
      case 'ok':
        return matchingAnswer(c, scope);
    }
  })
  .delete(`${MATCHING_PATH}/:siteRowId`, requireAuth, async (c) => {
    const scope = await matchingScope(c);
    if (scope instanceof Response) return scope;
    const siteRowId = c.req.param('siteRowId');
    if (!SITE_ROW_ID.test(siteRowId)) {
      return error(c, 400, ERRORS.VALIDATION_ERROR, INVALID_REQUEST);
    }
    if (!(await unlinkRow(c.env.DB, scope.championship, siteRowId))) {
      return error(c, 404, ERRORS.NOT_FOUND, 'Rapprochement introuvable.');
    }
    return matchingAnswer(c, scope);
  });

const INVALID_REQUEST = 'Requête invalide.';

interface MatchingScope {
  readonly championship: FollowedChampionshipRecord;
  readonly championships: readonly FollowedChampionshipRecord[];
}

type MatchingContext = Context<AppEnv, typeof MATCHING_PATH>;

/**
 * Scope of the matching routes: the caller must coach the team or be
 * `bureau-admin` (checked before any read), and the championship must be
 * followed by the team.
 */
async function matchingScope(
  c: MatchingContext,
): Promise<MatchingScope | Response> {
  const db = c.env.DB;
  const session = c.get('session');
  const teamId = c.req.param('teamId');
  const allowed =
    hasRole(session.roles, 'bureau-admin') ||
    isTeamCoach(await loadStatsAccess(db, session), teamId);
  if (!allowed || !(await new TeamRepository(db).findById(teamId))) {
    return error(c, 404, ERRORS.NOT_FOUND, 'Équipe introuvable.');
  }
  const championships = await new StatsRepository(db).ofTeam(teamId);
  const championship = championships.find(
    (f) => f.id === c.req.param('championshipId'),
  );
  if (!championship) {
    return error(c, 404, ERRORS.NOT_FOUND, 'Championnat introuvable.');
  }
  return { championship, championships };
}

async function matchingAnswer(c: MatchingContext, scope: MatchingScope) {
  const matching = await loadMatching(
    c.env.DB,
    scope.championship,
    scope.championships,
    new Date(),
  );
  return matching ? c.json(matching, 200) : upstreamUnavailable(c);
}

const upstreamUnavailable = (c: MatchingContext) =>
  error(
    c,
    502,
    ERRORS.UPSTREAM_UNAVAILABLE,
    'Le site de la fédération ne répond pas. Réessayez plus tard.',
  );
