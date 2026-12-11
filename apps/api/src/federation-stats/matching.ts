import { nameKey, type MatchingDto } from '@pumas/shared-contracts';
import { UserRepository } from '../auth/users';
import {
  TeamRosterRepository,
  type TeamPlayerAccount,
} from '../referentiel/team-roster';
import { byName, championshipRef } from './stats-mappers';
import {
  careerKeyPrefix,
  gameLogsKey,
  profileKey,
  readThrough,
  rosterKey,
  type Served,
} from './stats-reader';
import {
  StatsRepository,
  type FollowedChampionshipRecord,
  type MatchRecord,
} from './stats-repository';
import { fetchWbscText, teamPageUrl, type TeamPageRef } from './wbsc-client';
import {
  parseTeamPage,
  type SiteRosterRow,
  type TeamPage,
} from './wbsc-parsers';

/**
 * Matching of the federation site roster rows to club accounts. A site row
 * is shown to members only once it is linked to an account, so this module
 * decides everything that is displayed. Links are kept in
 * `site_player_matches`; the coach corrections are the rejections (a pair the
 * pass never proposes again) and the spellings (a manual link remembered for
 * the team's later championships).
 */

export interface MatchingContext {
  readonly championshipId: string;
  readonly roster: readonly SiteRosterRow[];
  readonly players: readonly TeamPlayerAccount[];
  readonly matches: readonly MatchRecord[];
  readonly rejections: readonly { siteRowId: string; userId: string }[];
  readonly spellings: readonly {
    nameKey: string;
    birthYear: number;
    userId: string;
  }[];
}

const rowKey = (row: SiteRosterRow) => nameKey(row.firstName, row.lastName);
const birthYearOf = (account: TeamPlayerAccount) =>
  Number(account.birthDate.slice(0, 4));
const pairKey = (siteRowId: string, userId: string) =>
  `${siteRowId}\n${userId}`;
const groupKey = (key: string, year: number) => `${key}\n${year}`;

/**
 * Links to add for the roster rows not matched yet (pure). Only current team
 * players are proposed, never an account already linked in the championship
 * (or earlier in the pass), nor one rejected for the row. Kept spellings come
 * first, for every row in roster order (`origin: 'manual'`), when no other
 * unmatched row has the same spelling; then a row with a known birth year is
 * linked (`origin: 'auto'`) to the only player with the same name key and
 * year, when no other unmatched row carries them.
 */
export function autoMatches(ctx: MatchingContext): MatchRecord[] {
  const matchedRows = new Set(ctx.matches.map((m) => m.siteRowId));
  const matchedUsers = new Set(ctx.matches.map((m) => m.userId));
  const rejected = new Set(
    ctx.rejections.map((r) => pairKey(r.siteRowId, r.userId)),
  );
  const added: MatchRecord[] = [];
  const free = (row: SiteRosterRow, userId: string) =>
    !matchedUsers.has(userId) && !rejected.has(pairKey(row.siteRowId, userId));
  const link = (
    row: SiteRosterRow,
    userId: string,
    origin: 'auto' | 'manual',
  ) => {
    matchedRows.add(row.siteRowId);
    matchedUsers.add(userId);
    added.push({
      championshipId: ctx.championshipId,
      siteRowId: row.siteRowId,
      userId,
      origin,
      siteFirstName: row.firstName,
      siteLastName: row.lastName,
      birthYear: row.birthYear,
      globalPlayerId: null,
    });
  };

  const currentPlayers = new Set(ctx.players.map((p) => p.id));
  /** Unmatched rows per `(name key, birth year or 0)`, at this point. */
  const unmatchedRowsPerGroup = () => {
    const counts = new Map<string, number>();
    for (const row of ctx.roster) {
      if (matchedRows.has(row.siteRowId)) continue;
      const group = groupKey(rowKey(row), row.birthYear ?? 0);
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    return counts;
  };

  const rowsBeforeSpellings = unmatchedRowsPerGroup();
  for (const row of ctx.roster) {
    if (matchedRows.has(row.siteRowId)) continue;
    const key = rowKey(row);
    const year = row.birthYear ?? 0;
    if (rowsBeforeSpellings.get(groupKey(key, year)) !== 1) continue;
    const spelling = ctx.spellings.find(
      (s) =>
        s.nameKey === key &&
        s.birthYear === year &&
        currentPlayers.has(s.userId) &&
        free(row, s.userId),
    );
    if (spelling) link(row, spelling.userId, 'manual');
  }

  const rowsBeforeAuto = unmatchedRowsPerGroup();
  for (const row of ctx.roster) {
    if (matchedRows.has(row.siteRowId) || row.birthYear === null) continue;
    const key = rowKey(row);
    if (rowsBeforeAuto.get(groupKey(key, row.birthYear)) !== 1) continue;
    const candidates = ctx.players.filter(
      (p) =>
        nameKey(p.firstName, p.lastName) === key &&
        birthYearOf(p) === row.birthYear &&
        free(row, p.id),
    );
    if (candidates.length === 1) link(row, candidates[0].id, 'auto');
  }
  return added;
}

/** Reads and parses a team page of the site (always the `fr` page). */
export async function readTeamPage(ref: TeamPageRef): Promise<TeamPage> {
  return parseTeamPage(await fetchWbscText(teamPageUrl(ref), 'page équipe'));
}

/**
 * The championship's roster as read on the site (through its D1 copy), after
 * linking the rows the automatic pass can match with the team's current
 * player accounts. `null`: the site is unreachable and there is no copy.
 * `page`: the team page already read, kept as the copy when the key has to
 * be read (a championship just followed), instead of a second site call.
 */
export async function loadRoster(
  db: D1Database,
  championship: FollowedChampionshipRecord,
  now: Date,
  page?: TeamPage,
): Promise<Served<TeamPage> | null> {
  const repo = new StatsRepository(db);
  const served = await readThrough(
    repo,
    rosterKey(championship.id),
    { championshipId: championship.id },
    page ? async () => page : () => readTeamPage(championship),
    now,
  );
  if (!served) return null;
  const roster = served.value;
  // The team page carries none of them today: skip the write until it does.
  if (
    roster.fedId !== null ||
    roster.eventId !== null ||
    roster.level !== null
  ) {
    await repo.setSiteIds(championship.id, roster);
  }
  const [players, matches, rejections, spellings] = await Promise.all([
    new TeamRosterRepository(db).accounts(championship.teamId),
    repo.matchesOf(championship.id),
    repo.rejectionsOf(championship.id),
    repo.spellingsOf(championship.teamId),
  ]);
  await repo.insertMatches(
    autoMatches({
      championshipId: championship.id,
      roster: roster.roster,
      players,
      matches,
      rejections,
      spellings,
    }),
  );
  return served;
}

/**
 * The coach's view of the matching for one championship: unmatched site rows
 * (roster order), current team players with no row, and every link, even of
 * accounts that left the team. `null` when the roster is unavailable.
 */
export async function loadMatching(
  db: D1Database,
  championship: FollowedChampionshipRecord,
  championships: readonly FollowedChampionshipRecord[],
  now: Date,
): Promise<MatchingDto | null> {
  const served = await loadRoster(db, championship, now);
  if (!served) return null;
  const [players, matches] = await Promise.all([
    new TeamRosterRepository(db).accounts(championship.teamId),
    new StatsRepository(db).matchesOf(championship.id),
  ]);
  const users = new Map(
    (await new UserRepository(db).findByIds(matches.map((m) => m.userId))).map(
      (u) => [u.id, u],
    ),
  );
  const matchedRows = new Set(matches.map((m) => m.siteRowId));
  const matchedUsers = new Set(matches.map((m) => m.userId));
  return {
    championships: championships.map(championshipRef),
    championshipId: championship.id,
    unmatchedRows: served.value.roster
      .filter((r) => !matchedRows.has(r.siteRowId))
      .map((r) => ({
        siteRowId: r.siteRowId,
        firstName: r.firstName,
        lastName: r.lastName,
        birthYear: r.birthYear,
      })),
    unmatchedPlayers: players
      .filter((p) => !matchedUsers.has(p.id))
      .map((p) => ({
        userId: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
      }))
      .sort(byName((p) => p)),
    matched: matches
      .flatMap((m) => {
        const user = users.get(m.userId);
        return user
          ? [
              {
                siteRowId: m.siteRowId,
                firstName: m.siteFirstName,
                lastName: m.siteLastName,
                birthYear: m.birthYear,
                userId: m.userId,
                userFirstName: user.firstName,
                userLastName: user.lastName,
                origin: m.origin,
              },
            ]
          : [];
      })
      .sort(
        byName((m) => ({
          firstName: m.userFirstName,
          lastName: m.userLastName,
        })),
      ),
  };
}

export type LinkOutcome =
  'ok' | 'unavailable' | 'row-not-found' | 'not-a-player' | 'conflict';

/**
 * Coach link of a roster row to a current team player. Uniqueness of the row
 * and of the account in the championship is left to the database: a link
 * that loses to another one (already there, or concurrent) is a `conflict`.
 * In the same transaction, the link lifts a rejection of the pair and keeps
 * the row's spelling for the team's later championships. `unavailable`: no
 * roster copy and the site unreachable.
 */
export async function linkRow(
  db: D1Database,
  championship: FollowedChampionshipRecord,
  siteRowId: string,
  userId: string,
  now: Date,
): Promise<LinkOutcome> {
  const served = await loadRoster(db, championship, now);
  if (!served) return 'unavailable';
  const row = served.value.roster.find((r) => r.siteRowId === siteRowId);
  if (!row) return 'row-not-found';
  const players = await new TeamRosterRepository(db).accounts(
    championship.teamId,
  );
  if (!players.some((p) => p.id === userId)) return 'not-a-player';
  return new StatsRepository(db).linkManually(
    championship.teamId,
    {
      championshipId: championship.id,
      siteRowId,
      userId,
      origin: 'manual',
      siteFirstName: row.firstName,
      siteLastName: row.lastName,
      birthYear: row.birthYear,
      globalPlayerId: null,
    },
    rowKey(row),
  );
}

/**
 * Coach undo of a link (automatic or manual), in one transaction: the pair is
 * rejected for the championship, the spelling that pointed the row to that
 * account is forgotten, and the copies read for that link are deleted.
 * `false` when the row has no link (or lost it meanwhile).
 */
export async function unlinkRow(
  db: D1Database,
  championship: FollowedChampionshipRecord,
  siteRowId: string,
): Promise<boolean> {
  const repo = new StatsRepository(db);
  const match = await repo.findMatch(championship.id, siteRowId);
  if (!match) return false;
  return repo.unlinkWithRejection(
    championship.teamId,
    match,
    nameKey(match.siteFirstName, match.siteLastName),
    [
      gameLogsKey(match.userId, championship.id),
      profileKey(championship.id, siteRowId),
    ],
    match.globalPlayerId
      ? [careerKeyPrefix(match.userId, match.globalPlayerId)]
      : [],
  );
}
