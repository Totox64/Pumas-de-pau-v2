import { nameKey, type MatchingDto } from '@pumas/shared-contracts';
import { UserRepository } from '../auth/users';
import {
  TeamRosterRepository,
  type TeamPlayerAccount,
} from '../referentiel/team-roster';
import {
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
import { fetchWbscText, teamPageUrl } from './wbsc-client';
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
 * Links to add for the roster rows not matched yet (pure). Kept spellings
 * come first, for every row in roster order (`origin: 'manual'`); then a row
 * with a known birth year is linked (`origin: 'auto'`) to the only current
 * team player with the same name key and year, when no other unmatched row
 * carries them. An account already linked in the championship, or rejected
 * for the row, is never proposed; one linked earlier in the pass neither.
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

  for (const row of ctx.roster) {
    if (matchedRows.has(row.siteRowId)) continue;
    const key = rowKey(row);
    const year = row.birthYear ?? 0;
    const spelling = ctx.spellings.find(
      (s) => s.nameKey === key && s.birthYear === year && free(row, s.userId),
    );
    if (spelling) link(row, spelling.userId, 'manual');
  }

  const unmatchedRowsPerGroup = new Map<string, number>();
  for (const row of ctx.roster) {
    if (matchedRows.has(row.siteRowId) || row.birthYear === null) continue;
    const group = groupKey(rowKey(row), row.birthYear);
    unmatchedRowsPerGroup.set(
      group,
      (unmatchedRowsPerGroup.get(group) ?? 0) + 1,
    );
  }
  for (const row of ctx.roster) {
    if (matchedRows.has(row.siteRowId) || row.birthYear === null) continue;
    const key = rowKey(row);
    if (unmatchedRowsPerGroup.get(groupKey(key, row.birthYear)) !== 1) continue;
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

/**
 * The championship's roster as read on the site (through its D1 copy), after
 * linking the rows the automatic pass can match with the team's current
 * player accounts. `null`: the site is unreachable and there is no copy.
 */
export async function loadRoster(
  db: D1Database,
  championship: FollowedChampionshipRecord,
  now: Date,
): Promise<Served<TeamPage> | null> {
  const repo = new StatsRepository(db);
  const served = await readThrough(
    repo,
    rosterKey(championship.id),
    { championshipId: championship.id },
    async () =>
      parseTeamPage(
        await fetchWbscText(teamPageUrl(championship), 'page équipe'),
      ),
    now,
  );
  if (!served) return null;
  const page = served.value;
  // The team page carries none of them today: skip the write until it does.
  if (page.fedId !== null || page.eventId !== null || page.level !== null) {
    await repo.setSiteIds(championship.id, page);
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
      roster: page.roster,
      players,
      matches,
      rejections,
      spellings,
    }),
  );
  return served;
}

const byName =
  <T>(name: (item: T) => { firstName: string; lastName: string }) =>
  (a: T, b: T) =>
    name(a).lastName.localeCompare(name(b).lastName, 'fr') ||
    name(a).firstName.localeCompare(name(b).firstName, 'fr');

/**
 * The coach's view of the matching for one championship: unmatched site rows
 * (roster order), current team players with no row, and every link, even of
 * accounts that left the team. `null` when the roster is unavailable.
 */
export async function loadMatching(
  db: D1Database,
  teamId: string,
  championship: FollowedChampionshipRecord,
  championships: readonly FollowedChampionshipRecord[],
  now: Date,
): Promise<MatchingDto | null> {
  const served = await loadRoster(db, championship, now);
  if (!served) return null;
  const [players, matches] = await Promise.all([
    new TeamRosterRepository(db).accounts(teamId),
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
    championships: championships.map((c) => ({
      id: c.id,
      name: c.name,
      season: c.season,
    })),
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

export type LinkOutcome = 'ok' | 'row-not-found' | 'not-a-player' | 'conflict';

/**
 * Coach link of a roster row to a current team player. Uniqueness of the row
 * and of the account in the championship is left to the database: a link
 * that loses to another one (already there, or concurrent) is a `conflict`.
 * The link lifts a rejection of the pair and keeps the row's spelling for the
 * team's later championships.
 */
export async function linkRow(
  db: D1Database,
  teamId: string,
  championship: FollowedChampionshipRecord,
  siteRowId: string,
  userId: string,
  now: Date,
): Promise<LinkOutcome> {
  const served = await loadRoster(db, championship, now);
  const row = served?.value.roster.find((r) => r.siteRowId === siteRowId);
  if (!row) return 'row-not-found';
  const players = await new TeamRosterRepository(db).accounts(teamId);
  if (!players.some((p) => p.id === userId)) return 'not-a-player';
  const repo = new StatsRepository(db);
  const inserted = await repo.insertMatches([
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
  ]);
  if (inserted === 0) return 'conflict';
  await repo.deleteRejection(championship.id, siteRowId, userId);
  await repo.upsertSpelling(teamId, rowKey(row), row.birthYear ?? 0, userId);
  return 'ok';
}

/**
 * Coach undo of a link (automatic or manual): the pair is rejected for the
 * championship, the spelling that pointed the row to that account is
 * forgotten, and the copies read for that link are deleted. `false` when the
 * row had no link.
 */
export async function unlinkRow(
  db: D1Database,
  teamId: string,
  championship: FollowedChampionshipRecord,
  siteRowId: string,
): Promise<boolean> {
  const repo = new StatsRepository(db);
  const removed = await repo.deleteMatch(championship.id, siteRowId);
  if (!removed) return false;
  await repo.addRejection(championship.id, siteRowId, removed.userId);
  await repo.deleteSpelling(
    teamId,
    nameKey(removed.siteFirstName, removed.siteLastName),
    removed.birthYear ?? 0,
    removed.userId,
  );
  await repo.deleteSnapshot(gameLogsKey(removed.userId, championship.id));
  await repo.deleteSnapshot(profileKey(championship.id, siteRowId));
  return true;
}
