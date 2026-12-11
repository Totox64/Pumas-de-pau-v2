import {
  STAT_FAMILIES,
  hasRole,
  type PlayerStatsDto,
  type SeasonRowDto,
  type StatFamily,
  type StatFamilyTables,
  type StatTableDto,
} from '@pumas/shared-contracts';
import type { UserRecord } from '../auth/users';
import { loadRoster } from './matching';
import {
  SNAPSHOT_MAX_AGE_MS,
  careerKey,
  dataAsOf,
  gameLogsKey,
  profileKey,
  readThrough,
} from './stats-reader';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
  type MatchRecord,
} from './stats-repository';
import { championshipRef } from './team-page';
import {
  careerUrl,
  fetchWbscJson,
  fetchWbscText,
  gameLogsUrl,
  playerPageUrl,
} from './wbsc-client';
import {
  parseCareer,
  parseGameLogs,
  parsePlayerProfile,
  type PlayerProfile,
} from './wbsc-parsers';

interface LinkedRow {
  readonly match: MatchRecord;
  readonly championship: FollowedChampionshipRecord;
}

/**
 * Runs the matching of each team the player plays, on its most recent
 * championship and only when he has no link there: at most one roster read
 * per team. `true` when a roster was read (links may have been added).
 */
async function matchOwnTeams(
  db: D1Database,
  repo: StatsRepository,
  user: UserRecord,
  linked: readonly LinkedRow[],
  now: Date,
): Promise<boolean> {
  const linkedIds = new Set(linked.map((l) => l.championship.id));
  const latest = await Promise.all(
    user.playedTeamIds.map(async (teamId) => (await repo.ofTeam(teamId))[0]),
  );
  let read = false;
  for (const championship of latest) {
    if (championship && !linkedIds.has(championship.id)) {
      await loadRoster(db, championship, now);
      read = true;
    }
  }
  return read;
}

/**
 * The site row's page (global id, site ids, levels, link). Read through its
 * copy until the global id and the championship's site ids are kept; once
 * they are, the last copy is used as is (the page is not read again before
 * the copy expires at 30 days). `null`: never read and the site unreachable.
 */
async function profileOf(
  repo: StatsRepository,
  { match, championship }: LinkedRow,
  now: Date,
): Promise<PlayerProfile | null> {
  const key = profileKey(championship.id, match.siteRowId);
  if (
    match.globalPlayerId &&
    championship.fedId &&
    championship.eventId &&
    championship.level
  ) {
    const copy = await repo.snapshot(key);
    if (
      copy?.payload &&
      now.getTime() - Date.parse(copy.fetchedAt) < SNAPSHOT_MAX_AGE_MS
    ) {
      return JSON.parse(copy.payload) as PlayerProfile;
    }
  }
  const served = await readThrough(
    repo,
    key,
    { championshipId: championship.id, userId: match.userId },
    async () =>
      parsePlayerProfile(
        await fetchWbscText(
          playerPageUrl(championship, match.siteRowId),
          'page joueur',
        ),
      ),
    now,
  );
  if (!served) return null;
  const profile = served.value;
  if (match.globalPlayerId === null) {
    await repo.setGlobalPlayerId(
      championship.id,
      match.siteRowId,
      profile.globalPlayerId,
    );
  }
  await repo.setSiteIds(championship.id, profile);
  return profile;
}

/** Match by match of one linked row, with that row's own global id. */
async function readGames(
  repo: StatsRepository,
  row: LinkedRow,
  profile: PlayerProfile | null,
  now: Date,
) {
  if (!profile) return null;
  const { match, championship } = row;
  const globalPlayerId = match.globalPlayerId ?? profile.globalPlayerId;
  const fedId = championship.fedId ?? profile.fedId;
  const eventId = championship.eventId ?? profile.eventId;
  if (!eventId) return null;
  return readThrough(
    repo,
    gameLogsKey(match.userId, championship.id),
    { userId: match.userId, championshipId: championship.id },
    async () =>
      parseGameLogs(
        await fetchWbscJson(
          gameLogsUrl(globalPlayerId, fedId, eventId),
          'matchs',
        ),
      ),
    now,
  );
}

/** Greatest season over every family of the career, `null` when empty. */
function latestSeason(career: StatFamilyTables<SeasonRowDto>): string | null {
  let latest: string | null = null;
  for (const family of STAT_FAMILIES) {
    for (const row of career[family]?.rows ?? []) {
      if (latest === null || row.season > latest) latest = row.season;
    }
  }
  return latest;
}

/** Per family, the rows of `season` without totals; families without it omitted. */
function seasonTables(
  career: StatFamilyTables<SeasonRowDto>,
  season: string | null,
): StatFamilyTables<SeasonRowDto> {
  const out: Partial<Record<StatFamily, StatTableDto<SeasonRowDto>>> = {};
  for (const family of STAT_FAMILIES) {
    const table = career[family];
    const rows = table?.rows.filter((r) => r.season === season) ?? [];
    if (table && rows.length > 0) {
      out[family] = { columns: table.columns, rows, totals: null };
    }
  }
  return out;
}

/**
 * An account's stats page. The figures follow the site player of the most
 * recent championship where the account is linked (the reference row): its
 * season and history, for one level at a time (requested, else the
 * championship's, else the first the site gives). The match by match is the
 * selected championship's (requested when the account is linked there, else
 * the most recent), read with that row's own global id. Profile, history and
 * match by match are all required: one missing with no copy gives
 * `unavailable`. `dataAsOf` dates the figures (history and match by match).
 */
export async function loadPlayerStats(
  db: D1Database,
  user: UserRecord,
  query: { championshipId?: string; level?: string },
  now: Date,
): Promise<PlayerStatsDto> {
  const repo = new StatsRepository(db);
  let rows = await repo.matchesOfUser(user.id);
  if (
    hasRole(user.roles, 'joueur') &&
    (await matchOwnTeams(db, repo, user, rows, now))
  ) {
    rows = await repo.matchesOfUser(user.id);
  }
  const none: PlayerStatsDto = {
    state: 'no-stats',
    player: { id: user.id, firstName: user.firstName, lastName: user.lastName },
    federationUrl: null,
    levels: [],
    level: null,
    season: null,
    currentSeason: {},
    career: {},
    championships: [],
    championshipId: null,
    games: {},
    dataAsOf: null,
  };
  const reference = rows[0];
  if (!reference) return none;
  const selected =
    rows.find((r) => r.championship.id === query.championshipId) ?? reference;
  const listed: PlayerStatsDto = {
    ...none,
    state: 'unavailable',
    federationUrl: playerPageUrl(
      reference.championship,
      reference.match.siteRowId,
    ).href,
    championships: rows.map((r) => championshipRef(r.championship)),
    championshipId: selected.championship.id,
  };

  const profile = await profileOf(repo, reference, now);
  if (!profile) return listed;
  const levels = profile.levels;
  const level =
    levels.find((l) => l.key === query.level)?.key ??
    reference.championship.level ??
    profile.level ??
    levels[0]?.key ??
    null;
  const withProfile: PlayerStatsDto = {
    ...listed,
    federationUrl: profile.federationUrl ?? listed.federationUrl,
    levels,
    level,
  };
  const globalPlayerId =
    reference.match.globalPlayerId ?? profile.globalPlayerId;
  const fedId = reference.championship.fedId ?? profile.fedId;
  const [career, games] = await Promise.all([
    level
      ? readThrough(
          repo,
          careerKey(user.id, globalPlayerId, level),
          { userId: user.id },
          async () =>
            parseCareer(
              await fetchWbscJson(
                careerUrl(globalPlayerId, fedId, level),
                'carrière',
              ),
            ),
          now,
        )
      : null,
    selected === reference
      ? readGames(repo, selected, profile, now)
      : profileOf(repo, selected, now).then((p) =>
          readGames(repo, selected, p, now),
        ),
  ]);
  if (!career || !games) return withProfile;
  const season = latestSeason(career.value);
  return {
    ...withProfile,
    state: 'ok',
    season,
    currentSeason: seasonTables(career.value, season),
    career: career.value,
    games: games.value,
    dataAsOf: dataAsOf([career, games]),
  };
}
