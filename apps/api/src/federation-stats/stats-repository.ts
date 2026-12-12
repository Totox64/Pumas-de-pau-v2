import { isUniqueViolation } from '../auth/users';

/** One championship followed by a team (`followed_championships`). */
export interface FollowedChampionshipRecord {
  readonly id: string;
  readonly teamId: string;
  readonly eventSlug: string;
  readonly wbscTeamId: string;
  readonly name: string;
  readonly siteTeamName: string;
  readonly season: string;
  readonly fedId: string | null;
  readonly eventId: string | null;
  readonly level: string | null;
  readonly createdAt: string;
}

/** One site row linked to a club account (`site_player_matches`). */
export interface MatchRecord {
  readonly championshipId: string;
  readonly siteRowId: string;
  readonly userId: string;
  readonly origin: 'auto' | 'manual';
  readonly siteFirstName: string;
  readonly siteLastName: string;
  readonly birthYear: number | null;
  readonly globalPlayerId: string | null;
}

/** One normalized copy of a site answer (`stats_snapshots`). */
export interface SnapshotRecord {
  /** `null`: a failed read with no copy to serve. */
  readonly payload: string | null;
  readonly fetchedAt: string;
  readonly retryAfter: string | null;
}

/** Row the copy lives and dies with (both optional: no owner = standalone). */
export interface SnapshotOwner {
  readonly championshipId?: string;
  readonly userId?: string;
}

export interface RejectionRecord {
  readonly siteRowId: string;
  readonly userId: string;
}

/** `birthYear` 0 = unknown. */
export interface SpellingRecord {
  readonly nameKey: string;
  readonly birthYear: number;
  readonly userId: string;
}

interface ChampionshipRow {
  id: string;
  team_id: string;
  event_slug: string;
  wbsc_team_id: string;
  name: string;
  team_name: string;
  season: string;
  fed_id: string | null;
  event_id: string | null;
  level: string | null;
  created_at: string;
}

interface MatchRow {
  championship_id: string;
  site_row_id: string;
  user_id: string;
  origin: 'auto' | 'manual';
  site_first_name: string;
  site_last_name: string;
  birth_year: number | null;
  global_player_id: string | null;
}

const CHAMPIONSHIP_COLUMNS =
  'id, team_id, event_slug, wbsc_team_id, name, team_name, season, fed_id, event_id, level, created_at';
const MATCH_COLUMNS =
  'championship_id, site_row_id, user_id, origin, site_first_name, site_last_name, birth_year, global_player_id';
/** Guard binding `(championship, row, account)`: that exact link exists. */
const PAIR_LINKED = `EXISTS (SELECT 1 FROM site_player_matches
  WHERE championship_id = ? AND site_row_id = ? AND user_id = ?)`;
/** Same order everywhere a team's championships are listed. */
const CHAMPIONSHIP_ORDER = 'season DESC, created_at DESC, rowid DESC';

const toChampionship = (r: ChampionshipRow): FollowedChampionshipRecord => ({
  id: r.id,
  teamId: r.team_id,
  eventSlug: r.event_slug,
  wbscTeamId: r.wbsc_team_id,
  name: r.name,
  siteTeamName: r.team_name,
  season: r.season,
  fedId: r.fed_id,
  eventId: r.event_id,
  level: r.level,
  createdAt: r.created_at,
});

const toMatch = (r: MatchRow): MatchRecord => ({
  championshipId: r.championship_id,
  siteRowId: r.site_row_id,
  userId: r.user_id,
  origin: r.origin,
  siteFirstName: r.site_first_name,
  siteLastName: r.site_last_name,
  birthYear: r.birth_year,
  globalPlayerId: r.global_player_id,
});

/**
 * Access to the player-statistics tables (D1, migration 0024): followed
 * championships, site-row-to-account links, coach corrections of the
 * matching, and the normalized copies of the site answers. Pure storage: who
 * may read or change what is decided by the routes and `stats-access`.
 */
export class StatsRepository {
  constructor(private readonly db: D1Database) {}

  // Followed championships

  async listAll(): Promise<FollowedChampionshipRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT ${CHAMPIONSHIP_COLUMNS} FROM followed_championships ORDER BY ${CHAMPIONSHIP_ORDER}`,
      )
      .all<ChampionshipRow>();
    return results.map(toChampionship);
  }

  /** A team's championships, most recent season first, then newest first. */
  async ofTeam(teamId: string): Promise<FollowedChampionshipRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT ${CHAMPIONSHIP_COLUMNS} FROM followed_championships WHERE team_id = ? ORDER BY ${CHAMPIONSHIP_ORDER}`,
      )
      .bind(teamId)
      .all<ChampionshipRow>();
    return results.map(toChampionship);
  }

  /** Among `teamIds`, the teams that follow at least one championship. */
  async teamIdsFollowing(teamIds: readonly string[]): Promise<Set<string>> {
    if (teamIds.length === 0) return new Set();
    const { results } = await this.db
      .prepare(
        `SELECT DISTINCT team_id FROM followed_championships
          WHERE team_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(teamIds))
      .all<{ team_id: string }>();
    return new Set(results.map((r) => r.team_id));
  }

  /** `'duplicate'`: the team already follows this `(event, site team)`. */
  async insertChampionship(
    r: FollowedChampionshipRecord,
  ): Promise<'ok' | 'duplicate'> {
    try {
      await this.db
        .prepare(
          `INSERT INTO followed_championships (${CHAMPIONSHIP_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          r.id,
          r.teamId,
          r.eventSlug,
          r.wbscTeamId,
          r.name,
          r.siteTeamName,
          r.season,
          r.fedId,
          r.eventId,
          r.level,
          r.createdAt,
        )
        .run();
      return 'ok';
    } catch (err) {
      if (
        isUniqueViolation(err, 'followed_championships.team_id') ||
        isUniqueViolation(err, 'followed_championships.event_slug')
      ) {
        return 'duplicate';
      }
      throw err;
    }
  }

  /** Deletes the championship with its links, rejections and copies (cascade). */
  async deleteChampionship(teamId: string, id: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        'DELETE FROM followed_championships WHERE team_id = ? AND id = ?',
      )
      .bind(teamId, id)
      .run();
    return result.meta.changes > 0;
  }

  /** Fills the site ids learned while reading; never overwrites a known one. */
  async setSiteIds(
    id: string,
    ids: {
      readonly fedId: string | null;
      readonly eventId: string | null;
      readonly level: string | null;
    },
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE followed_championships
            SET fed_id = COALESCE(fed_id, ?),
                event_id = COALESCE(event_id, ?),
                level = COALESCE(level, ?)
          WHERE id = ?`,
      )
      .bind(ids.fedId, ids.eventId, ids.level, id)
      .run();
  }

  // Links between site rows and accounts

  async matchesOf(championshipId: string): Promise<MatchRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT ${MATCH_COLUMNS} FROM site_player_matches WHERE championship_id = ? ORDER BY site_row_id`,
      )
      .bind(championshipId)
      .all<MatchRow>();
    return results.map(toMatch);
  }

  /**
   * Every link of an account, each with its championship, in the order of
   * `ofTeam` (most recent season first, then newest first) across teams.
   */
  async matchesOfUser(
    userId: string,
  ): Promise<
    { match: MatchRecord; championship: FollowedChampionshipRecord }[]
  > {
    const { results } = await this.db
      .prepare(
        `SELECT ${MATCH_COLUMNS.split(', ')
          .map((c) => `m.${c} AS m_${c}`)
          .join(', ')},
                ${CHAMPIONSHIP_COLUMNS.split(', ')
                  .map((c) => `c.${c} AS c_${c}`)
                  .join(', ')}
           FROM site_player_matches m
           JOIN followed_championships c ON c.id = m.championship_id
          WHERE m.user_id = ?
          ORDER BY c.season DESC, c.created_at DESC, c.rowid DESC`,
      )
      .bind(userId)
      .all<Record<string, string | number | null>>();
    return results.map((row) => {
      const pick = (prefix: string) =>
        Object.fromEntries(
          Object.entries(row)
            .filter(([k]) => k.startsWith(prefix))
            .map(([k, v]) => [k.slice(prefix.length), v]),
        );
      return {
        match: toMatch(pick('m_') as unknown as MatchRow),
        championship: toChampionship(pick('c_') as unknown as ChampionshipRow),
      };
    });
  }

  /**
   * Inserts links, silently skipping those whose row or account is already
   * linked in the championship (a concurrent pass won) and those whose pair
   * is rejected at insert time (undone since the rejections were read).
   * Reserved to the automatic pass: an explicit link goes through
   * `linkManually`, which lifts the rejection. Returns how many rows were
   * really inserted.
   */
  async insertMatches(rows: readonly MatchRecord[]): Promise<number> {
    if (rows.length === 0) return 0;
    const results = await this.db.batch(
      rows.map((r) =>
        this.db
          .prepare(
            `INSERT OR IGNORE INTO site_player_matches (${MATCH_COLUMNS})
             SELECT ?, ?, ?, ?, ?, ?, ?, ?
              WHERE NOT EXISTS (SELECT 1 FROM match_rejections
                                 WHERE championship_id = ? AND site_row_id = ? AND user_id = ?)`,
          )
          .bind(
            r.championshipId,
            r.siteRowId,
            r.userId,
            r.origin,
            r.siteFirstName,
            r.siteLastName,
            r.birthYear,
            r.globalPlayerId,
            r.championshipId,
            r.siteRowId,
            r.userId,
          ),
      ),
    );
    return results.reduce((sum, r) => sum + (r.meta.changes ?? 0), 0);
  }

  async findMatch(
    championshipId: string,
    siteRowId: string,
  ): Promise<MatchRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT ${MATCH_COLUMNS} FROM site_player_matches WHERE championship_id = ? AND site_row_id = ?`,
      )
      .bind(championshipId, siteRowId)
      .first<MatchRow>();
    return row ? toMatch(row) : null;
  }

  /**
   * Coach link, in one transaction: inserts `match`, then, only when that
   * exact link is in place, lifts the rejection of the pair and points the
   * spelling `(teamId, spellingKey, birthYear ?? 0)` to the account.
   * `'conflict'`: the row or the account is already linked.
   */
  async linkManually(
    teamId: string,
    match: MatchRecord,
    spellingKey: string,
  ): Promise<'ok' | 'conflict'> {
    const pair = [match.championshipId, match.siteRowId, match.userId];
    const [inserted] = await this.db.batch([
      this.db
        .prepare(
          `INSERT OR IGNORE INTO site_player_matches (${MATCH_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          match.championshipId,
          match.siteRowId,
          match.userId,
          match.origin,
          match.siteFirstName,
          match.siteLastName,
          match.birthYear,
          match.globalPlayerId,
        ),
      this.db
        .prepare(
          `DELETE FROM match_rejections
            WHERE championship_id = ? AND site_row_id = ? AND user_id = ?
              AND ${PAIR_LINKED}`,
        )
        .bind(...pair, ...pair),
      this.db
        .prepare(
          `INSERT INTO match_spellings (team_id, name_key, birth_year, user_id)
           SELECT ?, ?, ?, ? WHERE ${PAIR_LINKED}
           ON CONFLICT (team_id, name_key, birth_year) DO UPDATE SET user_id = excluded.user_id`,
        )
        .bind(teamId, spellingKey, match.birthYear ?? 0, match.userId, ...pair),
    ]);
    return (inserted.meta.changes ?? 0) > 0 ? 'ok' : 'conflict';
  }

  /**
   * Coach undo of `match`, in one transaction and only while that exact link
   * is in place: rejects the pair, forgets the spelling `(teamId,
   * spellingKey, birthYear ?? 0)` if it points to the account, deletes the
   * given copies (`snapshotKeys` exactly, `snapshotPrefixes` every key that
   * starts with one), then the link. `false` (nothing changed) when the link
   * is gone or now points to another account.
   */
  async unlinkWithRejection(
    teamId: string,
    match: MatchRecord,
    spellingKey: string,
    snapshotKeys: readonly string[],
    snapshotPrefixes: readonly string[],
  ): Promise<boolean> {
    const pair = [match.championshipId, match.siteRowId, match.userId];
    const results = await this.db.batch([
      this.db
        .prepare(
          `INSERT OR IGNORE INTO match_rejections (championship_id, site_row_id, user_id)
           SELECT ?, ?, ? WHERE ${PAIR_LINKED}`,
        )
        .bind(...pair, ...pair),
      this.db
        .prepare(
          `DELETE FROM match_spellings
            WHERE team_id = ? AND name_key = ? AND birth_year = ? AND user_id = ?
              AND ${PAIR_LINKED}`,
        )
        .bind(teamId, spellingKey, match.birthYear ?? 0, match.userId, ...pair),
      ...snapshotKeys.map((key) =>
        this.db
          .prepare(
            `DELETE FROM stats_snapshots WHERE key = ? AND ${PAIR_LINKED}`,
          )
          .bind(key, ...pair),
      ),
      ...snapshotPrefixes.map((prefix) =>
        this.db
          .prepare(
            `DELETE FROM stats_snapshots WHERE key LIKE ? ESCAPE '\\' AND ${PAIR_LINKED}`,
          )
          .bind(`${prefix.replace(/[\\%_]/g, '\\$&')}%`, ...pair),
      ),
      this.db
        .prepare(
          'DELETE FROM site_player_matches WHERE championship_id = ? AND site_row_id = ? AND user_id = ?',
        )
        .bind(...pair),
    ]);
    return (results[results.length - 1].meta.changes ?? 0) > 0;
  }

  async setGlobalPlayerId(
    championshipId: string,
    siteRowId: string,
    globalPlayerId: string,
  ): Promise<void> {
    await this.db
      .prepare(
        'UPDATE site_player_matches SET global_player_id = ? WHERE championship_id = ? AND site_row_id = ?',
      )
      .bind(globalPlayerId, championshipId, siteRowId)
      .run();
  }

  /** Among `userIds`, the accounts linked to at least one site row. */
  async userIdsMatched(userIds: readonly string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const { results } = await this.db
      .prepare(
        `SELECT DISTINCT user_id FROM site_player_matches
          WHERE user_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(userIds))
      .all<{ user_id: string }>();
    return new Set(results.map((r) => r.user_id));
  }

  /** Teams for which the account is linked to a site row. */
  async teamIdsMatching(userId: string): Promise<Set<string>> {
    const { results } = await this.db
      .prepare(
        `SELECT DISTINCT c.team_id FROM site_player_matches m
           JOIN followed_championships c ON c.id = m.championship_id
          WHERE m.user_id = ?`,
      )
      .bind(userId)
      .all<{ team_id: string }>();
    return new Set(results.map((r) => r.team_id));
  }

  // Coach corrections

  async rejectionsOf(championshipId: string): Promise<RejectionRecord[]> {
    const { results } = await this.db
      .prepare(
        'SELECT site_row_id, user_id FROM match_rejections WHERE championship_id = ? ORDER BY site_row_id, user_id',
      )
      .bind(championshipId)
      .all<{ site_row_id: string; user_id: string }>();
    return results.map((r) => ({
      siteRowId: r.site_row_id,
      userId: r.user_id,
    }));
  }

  async spellingsOf(teamId: string): Promise<SpellingRecord[]> {
    const { results } = await this.db
      .prepare(
        'SELECT name_key, birth_year, user_id FROM match_spellings WHERE team_id = ? ORDER BY name_key, birth_year',
      )
      .bind(teamId)
      .all<{ name_key: string; birth_year: number; user_id: string }>();
    return results.map((r) => ({
      nameKey: r.name_key,
      birthYear: r.birth_year,
      userId: r.user_id,
    }));
  }

  // Copies of the site answers

  async snapshot(key: string): Promise<SnapshotRecord | null> {
    const row = await this.db
      .prepare(
        'SELECT payload, fetched_at, retry_after FROM stats_snapshots WHERE key = ?',
      )
      .bind(key)
      .first<{
        payload: string | null;
        fetched_at: string;
        retry_after: string | null;
      }>();
    return row
      ? {
          payload: row.payload,
          fetchedAt: row.fetched_at,
          retryAfter: row.retry_after,
        }
      : null;
  }

  /** Replaces the copy with a fresh one and lifts the retry pause. */
  async saveSnapshot(
    key: string,
    owner: SnapshotOwner,
    payload: string,
    fetchedAt: string,
  ): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO stats_snapshots (key, championship_id, user_id, payload, fetched_at, retry_after)
         VALUES (?, ?, ?, ?, ?, NULL)
         ON CONFLICT (key) DO UPDATE SET payload = excluded.payload,
           fetched_at = excluded.fetched_at, retry_after = NULL`,
      )
      .bind(
        key,
        owner.championshipId ?? null,
        owner.userId ?? null,
        payload,
        fetchedAt,
      )
      .run();
  }

  /**
   * Claims the key for one site read: sets the pause `retryAfter` (keeping
   * payload and date; with no row, a `payload NULL` row dated `now`) in one
   * statement, only while the row is still as `seen` (`null`: no row). `false`
   * when another reader changed it first: that reader does the site read.
   */
  async claimSnapshot(
    key: string,
    owner: SnapshotOwner,
    seen: SnapshotRecord | null,
    retryAfter: string,
    now: string,
  ): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO stats_snapshots (key, championship_id, user_id, payload, fetched_at, retry_after)
         VALUES (?, ?, ?, NULL, ?, ?)
         ON CONFLICT (key) DO UPDATE SET retry_after = excluded.retry_after
         WHERE ? IS NOT NULL
           AND stats_snapshots.fetched_at IS ?
           AND stats_snapshots.retry_after IS ?`,
      )
      .bind(
        key,
        owner.championshipId ?? null,
        owner.userId ?? null,
        now,
        retryAfter,
        seen ? 1 : null,
        seen?.fetchedAt ?? null,
        seen?.retryAfter ?? null,
      )
      .run();
    return result.meta.changes > 0;
  }

  /** Lifts a claim whose read failed for a reason other than the site. */
  async releaseSnapshot(key: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          'DELETE FROM stats_snapshots WHERE key = ? AND payload IS NULL',
        )
        .bind(key),
      this.db
        .prepare('UPDATE stats_snapshots SET retry_after = NULL WHERE key = ?')
        .bind(key),
    ]);
  }

  /**
   * Pauses new calls for the key until `retryAfter`. An existing copy keeps
   * its payload and date; with none, a `payload NULL` row dated `now` records
   * the failure.
   */
  async pauseSnapshot(
    key: string,
    owner: SnapshotOwner,
    retryAfter: string,
    now: string,
  ): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO stats_snapshots (key, championship_id, user_id, payload, fetched_at, retry_after)
         VALUES (?, ?, ?, NULL, ?, ?)
         ON CONFLICT (key) DO UPDATE SET retry_after = excluded.retry_after`,
      )
      .bind(
        key,
        owner.championshipId ?? null,
        owner.userId ?? null,
        now,
        retryAfter,
      )
      .run();
  }

  async deleteSnapshot(key: string): Promise<void> {
    await this.db
      .prepare('DELETE FROM stats_snapshots WHERE key = ?')
      .bind(key)
      .run();
  }

  /** Deletes the copies fetched strictly before `cutoff`; returns how many. */
  async purgeSnapshots(cutoff: string): Promise<number> {
    const result = await this.db
      .prepare('DELETE FROM stats_snapshots WHERE fetched_at < ?')
      .bind(cutoff)
      .run();
    return result.meta.changes;
  }
}
