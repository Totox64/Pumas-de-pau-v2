import {
  STAT_FAMILIES,
  type ChampionshipRefDto,
  type StatFamily,
  type StatFamilyTables,
  type StatTableDto,
  type StatsViewerMark,
  type TeamPlayerRowDto,
  type TeamStatsDto,
  type TeamTotalsRowDto,
} from '@pumas/shared-contracts';
import { UserRepository } from '../auth/users';
import type { CallerAccess } from '../evenements/scope';
import { loadRoster } from './matching';
import { dataAsOf, eventStatsKey, readThrough } from './stats-reader';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
} from './stats-repository';
import { eventStatsUrl, fetchWbscJson } from './wbsc-client';
import {
  parseEventPlayers,
  parseEventTeams,
  type SiteEventPlayerRow,
  type SiteEventTeamRow,
} from './wbsc-parsers';

/**
 * Copy of a championship's stats (`event-stats:<id>`): our team's player rows
 * only (never another club's players) and every team's totals.
 */
export interface EventStatsCopy {
  readonly players: Readonly<
    Record<StatFamily, StatTableDto<SiteEventPlayerRow>>
  >;
  readonly teams: Readonly<Record<StatFamily, StatTableDto<SiteEventTeamRow>>>;
}

export const championshipRef = (
  c: FollowedChampionshipRecord,
): ChampionshipRefDto => ({ id: c.id, name: c.name, season: c.season });

/**
 * Reads the six championship answers in parallel. One unexpected answer
 * fails the whole read (`WbscError`), so the previous copy is served whole.
 */
async function readEventStats(
  championship: FollowedChampionshipRecord,
): Promise<EventStatsCopy> {
  const read = (section: 'players' | 'teams', family: StatFamily) =>
    fetchWbscJson(
      eventStatsUrl(championship.eventSlug, section, family),
      `stats du championnat (${section === 'players' ? 'joueurs' : 'équipes'}, ${family})`,
    );
  const tables = await Promise.all(
    STAT_FAMILIES.map(async (family) => {
      const [players, teams] = await Promise.all([
        read('players', family).then(parseEventPlayers),
        read('teams', family).then(parseEventTeams),
      ]);
      return { family, players, teams };
    }),
  );
  const players = {} as Record<StatFamily, StatTableDto<SiteEventPlayerRow>>;
  const teams = {} as Record<StatFamily, StatTableDto<SiteEventTeamRow>>;
  for (const t of tables) {
    players[t.family] = {
      ...t.players,
      rows: t.players.rows.filter(
        (r) => r.wbscTeamId === championship.wbscTeamId,
      ),
    };
    teams[t.family] = t.teams;
  }
  return { players, teams };
}

/** The families left with at least one row once `mapRows` has run. */
function mapTables<S, R>(
  tables: Readonly<Record<StatFamily, StatTableDto<S>>>,
  mapRows: (rows: readonly S[]) => R[],
): StatFamilyTables<R> {
  const out: Partial<Record<StatFamily, StatTableDto<R>>> = {};
  for (const family of STAT_FAMILIES) {
    const table = tables[family];
    const rows = table ? mapRows(table.rows) : [];
    if (rows.length > 0)
      out[family] = { columns: table.columns, rows, totals: null };
  }
  return out;
}

/**
 * A team's stats page for one of its followed championships (the requested
 * one when it is the team's, else the most recent): the linked accounts'
 * rows, under the accounts' names (site rows without a link never leave the
 * API here), and every team's totals with ours flagged. Runs the automatic
 * matching on the roster first. `unavailable`: no copy of the championship
 * stats and the site unreachable. `dataAsOf` dates the stats copy only (the
 * roster copy is not displayed).
 */
export async function loadTeamStats(
  db: D1Database,
  access: CallerAccess,
  team: { id: string; name: string },
  championshipId: string | undefined,
  now: Date,
): Promise<TeamStatsDto> {
  const repo = new StatsRepository(db);
  const championships = await repo.ofTeam(team.id);
  const empty = {
    team: { id: team.id, name: team.name },
    championships: championships.map(championshipRef),
    players: {},
    teams: {},
    dataAsOf: null,
  };
  const selected =
    championships.find((c) => c.id === championshipId) ?? championships[0];
  if (!selected) {
    return { ...empty, state: 'no-championship', championshipId: null };
  }

  await loadRoster(db, selected, now);
  const served = await readThrough(
    repo,
    eventStatsKey(selected.id),
    { championshipId: selected.id },
    () => readEventStats(selected),
    now,
  );
  if (!served) {
    return { ...empty, state: 'unavailable', championshipId: selected.id };
  }

  const matches = await repo.matchesOf(selected.id);
  const users = new Map(
    (await new UserRepository(db).findByIds(matches.map((m) => m.userId))).map(
      (u) => [u.id, u],
    ),
  );
  const accountOf = new Map(
    matches.flatMap((m) => {
      const user = users.get(m.userId);
      return user ? [[m.siteRowId, user] as const] : [];
    }),
  );
  const children = new Set(access.children.map((c) => c.id));
  const markOf = (userId: string): StatsViewerMark | null =>
    userId === access.userId ? 'self' : children.has(userId) ? 'child' : null;

  const players = mapTables<SiteEventPlayerRow, TeamPlayerRowDto>(
    served.value.players,
    (rows) =>
      rows
        .flatMap((r) => {
          const user = accountOf.get(r.siteRowId);
          return user && r.wbscTeamId === selected.wbscTeamId
            ? [
                {
                  userId: user.id,
                  firstName: user.firstName,
                  lastName: user.lastName,
                  mark: markOf(user.id),
                  values: r.values,
                },
              ]
            : [];
        })
        .sort(
          (a, b) =>
            a.lastName.localeCompare(b.lastName, 'fr') ||
            a.firstName.localeCompare(b.firstName, 'fr'),
        ),
  );
  const teams = mapTables<SiteEventTeamRow, TeamTotalsRowDto>(
    served.value.teams,
    (rows) =>
      rows.map((r) => ({
        name: r.name,
        ours: r.wbscTeamId === selected.wbscTeamId,
        values: r.values,
      })),
  );
  return {
    ...empty,
    state: 'ok',
    championshipId: selected.id,
    players,
    teams,
    dataAsOf: dataAsOf([served]),
  };
}
