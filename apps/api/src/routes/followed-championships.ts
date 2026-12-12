import { Hono } from 'hono';
import {
  FOLLOWED_CHAMPIONSHIPS_MAX,
  PLAYER_STATS_ERROR_CODES,
  parseFollowChampionship,
  type FollowedChampionshipDto,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { requireRole } from '../middleware/auth';
import { noStore } from '../http/no-store';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { TeamRepository } from '../referentiel/teams';
import { followChampionship } from '../federation-stats/follow-championship';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
} from '../federation-stats/stats-repository';
import { parseTeamPageUrl } from '../federation-stats/wbsc-client';

const ERRORS = PLAYER_STATS_ERROR_CODES;
const INVALID_URL_MESSAGE =
  "Cette adresse n'est pas celle d'une page d'équipe sur ffbs.wbsc.org.";

const toDto = (r: FollowedChampionshipRecord): FollowedChampionshipDto => ({
  id: r.id,
  teamId: r.teamId,
  name: r.name,
  siteTeamName: r.siteTeamName,
  season: r.season,
});

/**
 * Championships followed by the teams (`bureau-admin` only): the board pastes
 * the address of a team page on the federation site; the API reads it (always
 * the `fr` page), records the championship, keeps the roster copy and runs the
 * automatic matching.
 */
export const followedChampionshipsRoute = new Hono<AppEnv>()
  .use('/championnats-suivis', noStore)
  .use('/teams/:id/championnats', noStore)
  .use('/teams/:id/championnats/*', noStore)
  .get('/championnats-suivis', requireRole('bureau-admin'), async (c) => {
    const all = await new StatsRepository(c.env.DB).listAll();
    return c.json({ championships: all.map(toDto) }, 200);
  })
  .post('/teams/:id/championnats', requireRole('bureau-admin'), async (c) => {
    const teamId = c.req.param('id');
    if (!(await new TeamRepository(c.env.DB).findById(teamId))) {
      return error(c, 404, ERRORS.NOT_FOUND, 'Équipe introuvable.');
    }
    const input = parseFollowChampionship(await readJson(c));
    const ref = input ? parseTeamPageUrl(input.url) : null;
    if (!ref) {
      return error(c, 400, ERRORS.INVALID_URL, INVALID_URL_MESSAGE);
    }
    const followed = await followChampionship(
      c.env.DB,
      teamId,
      ref,
      new Date(),
    );
    switch (followed.outcome) {
      case 'limit-reached':
        return error(
          c,
          409,
          ERRORS.LIMIT_REACHED,
          `${FOLLOWED_CHAMPIONSHIPS_MAX} championnats suivis au plus par équipe.`,
        );
      case 'already-followed':
        return error(
          c,
          409,
          ERRORS.ALREADY_FOLLOWED,
          'Ce championnat est déjà suivi par cette équipe.',
        );
      case 'unreachable':
        return error(
          c,
          502,
          ERRORS.UPSTREAM_UNAVAILABLE,
          'Le site de la fédération ne répond pas. Réessayez plus tard.',
        );
      case 'not-a-team-page':
        return error(c, 400, ERRORS.INVALID_URL, INVALID_URL_MESSAGE);
      case 'ok':
        return c.json({ championship: toDto(followed.championship) }, 201);
    }
  })
  .delete(
    '/teams/:id/championnats/:championshipId',
    requireRole('bureau-admin'),
    async (c) => {
      const deleted = await new StatsRepository(c.env.DB).deleteChampionship(
        c.req.param('id'),
        c.req.param('championshipId'),
      );
      if (!deleted) {
        return error(
          c,
          404,
          ERRORS.NOT_FOUND,
          'Championnat introuvable pour cette équipe.',
        );
      }
      return c.body(null, 204);
    },
  );
