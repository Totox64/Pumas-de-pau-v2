import { Hono } from 'hono';
import {
  FOLLOWED_CHAMPIONSHIPS_MAX,
  PLAYER_STATS_ERROR_CODES,
  type FollowChampionshipInput,
  type FollowedChampionshipDto,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { requireRole } from '../middleware/auth';
import { noStore } from '../http/no-store';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { TeamRepository } from '../referentiel/teams';
import { loadRoster } from '../federation-stats/matching';
import { rosterKey } from '../federation-stats/stats-reader';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
} from '../federation-stats/stats-repository';
import {
  WbscError,
  fetchWbscText,
  parseTeamPageUrl,
  teamPageUrl,
} from '../federation-stats/wbsc-client';
import { parseTeamPage } from '../federation-stats/wbsc-parsers';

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
    const body = (await readJson(c)) as Partial<FollowChampionshipInput> | null;
    const ref =
      typeof body?.url === 'string' ? parseTeamPageUrl(body.url) : null;
    if (!ref) {
      return error(c, 400, ERRORS.INVALID_URL, INVALID_URL_MESSAGE);
    }
    const repo = new StatsRepository(c.env.DB);
    const followed = await repo.ofTeam(teamId);
    if (followed.length >= FOLLOWED_CHAMPIONSHIPS_MAX) {
      return error(
        c,
        409,
        ERRORS.LIMIT_REACHED,
        `${FOLLOWED_CHAMPIONSHIPS_MAX} championnats suivis au plus par équipe.`,
      );
    }
    const alreadyFollowed = () =>
      error(
        c,
        409,
        ERRORS.ALREADY_FOLLOWED,
        'Ce championnat est déjà suivi par cette équipe.',
      );
    if (
      followed.some(
        (f) => f.eventSlug === ref.eventSlug && f.wbscTeamId === ref.wbscTeamId,
      )
    ) {
      return alreadyFollowed();
    }

    let page;
    try {
      page = parseTeamPage(
        await fetchWbscText(teamPageUrl(ref), 'page équipe'),
      );
    } catch (err) {
      if (!(err instanceof WbscError)) throw err;
      return err.failure === 'unreachable'
        ? error(
            c,
            502,
            ERRORS.UPSTREAM_UNAVAILABLE,
            'Le site de la fédération ne répond pas. Réessayez plus tard.',
          )
        : error(c, 400, ERRORS.INVALID_URL, INVALID_URL_MESSAGE);
    }

    const now = new Date();
    const record: FollowedChampionshipRecord = {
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
    if ((await repo.insertChampionship(record)) === 'duplicate') {
      return alreadyFollowed();
    }
    await repo.saveSnapshot(
      rosterKey(record.id),
      { championshipId: record.id },
      JSON.stringify(page),
      now.toISOString(),
    );
    // Serves the copy just saved (fresh, no second call) and links the rows.
    await loadRoster(c.env.DB, record, now);
    return c.json({ championship: toDto(record) }, 201);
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
