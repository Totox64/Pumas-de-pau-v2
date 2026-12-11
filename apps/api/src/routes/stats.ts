import { Hono } from 'hono';
import { PLAYER_STATS_ERROR_CODES } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { UserRepository } from '../auth/users';
import { requireAuth } from '../middleware/auth';
import { noStore } from '../http/no-store';
import { error } from '../http/responses';
import { TeamRepository } from '../referentiel/teams';
import { loadPlayerStats } from '../federation-stats/player-page';
import {
  canSeePlayer,
  canSeeTeam,
  loadStatsAccess,
  statsDestinations,
} from '../federation-stats/stats-access';
import { StatsRepository } from '../federation-stats/stats-repository';
import { championshipRef, loadTeamStats } from '../federation-stats/team-page';

const ERRORS = PLAYER_STATS_ERROR_CODES;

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
  });
