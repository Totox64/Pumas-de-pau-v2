import {
  addDays,
  adultBirthDateCutoff,
  EXPENSE_MATCH_WINDOW_DAYS,
} from '@pumas/shared-contracts';
import type {
  ExpenseMatchRefDto,
  ExpensePayeeDto,
  ExpensePayeeGroup,
} from '@pumas/shared-contracts';
import { EFFECTIVE_CHILD_SQL } from '../family/family-rules';

const byName = new Intl.Collator('fr');

/**
 * Matches of the team whose date lies in the last 92 days (today included),
 * latest first. Trainings and future matches are not proposed.
 */
export async function listRecentMatches(
  db: D1Database,
  teamId: string,
  today: string,
): Promise<ExpenseMatchRefDto[]> {
  const { results } = await db
    .prepare(
      `SELECT id, starts_at, location FROM events
       WHERE team_id = ? AND type = 'match'
         AND substr(starts_at, 1, 10) BETWEEN ? AND ?
       ORDER BY starts_at DESC, id`,
    )
    .bind(teamId, addDays(today, -EXPENSE_MATCH_WINDOW_DAYS), today)
    .all<{ id: string; starts_at: string; location: string | null }>();
  return results.map((r) => ({
    id: r.id,
    startsAt: r.starts_at,
    location: r.location,
  }));
}

/** No match, the match already linked, or a match of the team. */
export async function matchAllowed(
  db: D1Database,
  eventId: string | null,
  teamId: string,
  linkedEventId: string | undefined | null,
): Promise<boolean> {
  if (eventId === null || eventId === linkedEventId) return true;
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM events WHERE id = ? AND team_id = ? AND type = 'match'`,
    )
    .bind(eventId, teamId)
    .first();
  return row !== null;
}

const GROUP_RANK: Readonly<Record<ExpensePayeeGroup, number>> = {
  coaches: 0,
  players: 1,
  parents: 2,
  accounts: 3,
};

interface PayeeRow {
  id: string;
  first_name: string;
  last_name: string;
  grp: ExpensePayeeGroup;
}

/**
 * People who may be reimbursed for a report, adults only. Bureau: every adult
 * account (group `accounts`). Otherwise the coaches, players and the parents
 * with an effective link (DF-021: the child is a minor or has no login,
 * `EFFECTIVE_CHILD_SQL`) of the team, or, for a Club report
 * (`teamId` null), of every team the caller coaches, plus the caller among the
 * coaches. Each account once, in the first group that holds it, sorted by last
 * then first name.
 */
export async function listPayees(
  db: D1Database,
  caller: { userId: string; bureau: boolean },
  teamId: string | null,
  now: Date = new Date(),
): Promise<ExpensePayeeDto[]> {
  const cutoff = adultBirthDateCutoff(now);
  const { results } = caller.bureau
    ? await db
        .prepare(
          `SELECT id, first_name, last_name, 'accounts' AS grp
           FROM users WHERE birth_date <= ?`,
        )
        .bind(cutoff)
        .all<PayeeRow>()
    : await db
        .prepare(
          // A non-bureau caller here always holds `coach` (route guard), so
          // `user_teams` is its coached teams, as in `loadCoachedTeamIds`.
          // The statement numbers its parameters: the cutoff is `?2`.
          `WITH scope_teams(id) AS (
             SELECT ?1 WHERE ?1 IS NOT NULL
             UNION
             SELECT team_id FROM user_teams WHERE user_id = ?3 AND ?1 IS NULL
           )
           SELECT u.id, u.first_name, u.last_name, g.grp
           FROM (
             SELECT t.user_id AS id, 'coaches' AS grp
             FROM user_teams t
             JOIN user_roles r ON r.user_id = t.user_id AND r.role = 'coach'
             WHERE t.team_id IN (SELECT id FROM scope_teams)
             UNION ALL
             SELECT ?3, 'coaches' WHERE ?1 IS NULL
             UNION ALL
             SELECT t.user_id, 'players'
             FROM user_played_teams t
             JOIN user_roles r ON r.user_id = t.user_id AND r.role = 'joueur'
             WHERE t.team_id IN (SELECT id FROM scope_teams)
             UNION ALL
             SELECT p.parent_id, 'parents'
             FROM user_parents p
             JOIN users c ON c.id = p.user_id
             JOIN user_roles r ON r.user_id = c.id AND r.role = 'joueur'
             JOIN user_played_teams t ON t.user_id = c.id
               AND t.team_id IN (SELECT id FROM scope_teams)
             WHERE ${EFFECTIVE_CHILD_SQL.replace('?', '?2')}
           ) g
           JOIN users u ON u.id = g.id
           WHERE u.birth_date <= ?2`,
        )
        .bind(teamId, cutoff, caller.userId)
        .all<PayeeRow>();

  const best = new Map<string, PayeeRow>();
  for (const row of results) {
    const held = best.get(row.id);
    if (!held || GROUP_RANK[row.grp] < GROUP_RANK[held.grp]) {
      best.set(row.id, row);
    }
  }
  return [...best.values()]
    .sort(
      (a, b) =>
        GROUP_RANK[a.grp] - GROUP_RANK[b.grp] ||
        byName.compare(a.last_name, b.last_name) ||
        byName.compare(a.first_name, b.first_name) ||
        a.id.localeCompare(b.id),
    )
    .map((r) => ({
      userId: r.id,
      firstName: r.first_name,
      lastName: r.last_name,
      group: r.grp,
    }));
}

/** "First Last" of the account when it is one of `listPayees`, else `null`. */
export async function resolvePayeeName(
  db: D1Database,
  caller: { userId: string; bureau: boolean },
  teamId: string | null,
  payeeUserId: string,
  now?: Date,
): Promise<string | null> {
  const payees = await listPayees(db, caller, teamId, now);
  const found = payees.find((p) => p.userId === payeeUserId);
  return found ? `${found.firstName} ${found.lastName}` : null;
}
