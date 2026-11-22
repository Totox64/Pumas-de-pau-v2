import type {
  AttendanceCountsDto,
  AttendanceRateRowDto,
  AttendanceRateTeamDto,
  EventType,
} from '@pumas/shared-contracts';
import type { CallerAccess } from '../evenements/scope';

type RateScope = 'all' | ReadonlySet<string>;

/**
 * Whose rates the caller reads, per team: every current player of a coached
 * team (`coachedTeamIds`, never `teamScope`: the bureau is not a coach), else
 * the caller's own account on each played team and each player child on the
 * teams that child plays in.
 */
export function rateScopes(
  access: CallerAccess,
): Map<string, 'all' | Set<string>> {
  const scopes = new Map<string, 'all' | Set<string>>();
  const add = (teamId: string, userId: string) => {
    const current = scopes.get(teamId);
    if (current === 'all') return;
    if (current) current.add(userId);
    else scopes.set(teamId, new Set([userId]));
  };
  for (const teamId of access.coachedTeamIds) scopes.set(teamId, 'all');
  for (const teamId of access.playedTeamIds) add(teamId, access.userId);
  for (const child of access.children)
    for (const teamId of child.playedTeamIds) add(teamId, child.id);
  return scopes;
}

interface PlayerRow {
  team_id: string;
  team_name: string;
  user_id: string | null;
  first_name: string | null;
  last_name: string | null;
}
interface AggregateRow {
  team_id: string;
  type: EventType;
  user_id: string;
  counted: number;
  present: number;
  absent: number;
  unanswered: number;
}
interface EventCountRow {
  team_id: string;
  type: EventType;
  counted: number;
}

/** Current players (role `joueur` + played team) of the given teams; a team without player still yields one row. */
const CURRENT_PLAYERS = `
SELECT t.id AS team_id, t.name AS team_name, u.id AS user_id, u.first_name, u.last_name
FROM teams t
LEFT JOIN user_played_teams upt ON upt.team_id = t.id
  AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = upt.user_id AND r.role = 'joueur')
LEFT JOIN users u ON u.id = upt.user_id
WHERE t.id IN (SELECT value FROM json_each(?))`;

/**
 * Counted: started, frozen, of the team, starting in the period, the player in
 * the frozen list. The state is the final one (coach corrections included).
 */
const AGGREGATE = `
SELECT e.team_id, e.type, ei.user_id,
       COUNT(*) AS counted,
       COALESCE(SUM(ei.status = 'present'), 0) AS present,
       COALESCE(SUM(ei.status = 'absent'), 0) AS absent,
       COALESCE(SUM(ei.status IS NULL), 0) AS unanswered
FROM events e
JOIN event_invitees ei ON ei.event_id = e.id
WHERE e.team_id IN (SELECT value FROM json_each(?))
  AND ei.user_id IN (SELECT value FROM json_each(?))
  AND e.invitees_frozen_at IS NOT NULL
  AND e.starts_at <= ? AND e.starts_at >= ? AND e.starts_at <= ?
GROUP BY e.team_id, e.type, ei.user_id`;

/**
 * Header counts: the countable events of the team (started, frozen, in the
 * period, with at least one invitee row). An event frozen without any row,
 * like those frozen empty by the migration, stays out of the rates.
 */
const EVENT_COUNTS = `
SELECT e.team_id, e.type, COUNT(*) AS counted
FROM events e
WHERE e.team_id IN (SELECT value FROM json_each(?))
  AND e.invitees_frozen_at IS NOT NULL
  AND e.starts_at <= ? AND e.starts_at >= ? AND e.starts_at <= ?
  AND EXISTS (SELECT 1 FROM event_invitees ei WHERE ei.event_id = e.id)
GROUP BY e.team_id, e.type`;

const ZERO: AttendanceCountsDto = {
  counted: 0,
  present: 0,
  absent: 0,
  unanswered: 0,
};

/**
 * Rates per team, type and player over `period` (`YYYY-MM-DD` bounds,
 * inclusive); `nowLocal` is club local time. Three reads at most; lists travel
 * as one JSON parameter. Teams sorted by name, rows by first then last name.
 */
export async function loadRates(
  db: D1Database,
  scopes: ReadonlyMap<string, RateScope>,
  period: { from: string; to: string },
  nowLocal: string,
): Promise<AttendanceRateTeamDto[]> {
  if (scopes.size === 0) return [];
  const teamIds = JSON.stringify([...scopes.keys()]);
  const periodArgs = [nowLocal, `${period.from}T00:00`, `${period.to}T23:59`];

  const { results: players } = await db
    .prepare(CURRENT_PLAYERS)
    .bind(teamIds)
    .all<PlayerRow>();

  interface TeamAcc {
    name: string;
    rows: { userId: string; firstName: string; lastName: string }[];
  }
  const teams = new Map<string, TeamAcc>();
  for (const p of players) {
    const acc = teams.get(p.team_id) ?? { name: p.team_name, rows: [] };
    teams.set(p.team_id, acc);
    const scope = scopes.get(p.team_id);
    if (p.user_id === null || !scope) continue;
    if (scope === 'all' || scope.has(p.user_id))
      acc.rows.push({
        userId: p.user_id,
        firstName: p.first_name ?? '',
        lastName: p.last_name ?? '',
      });
  }
  for (const [teamId, acc] of teams)
    if (acc.rows.length === 0 && scopes.get(teamId) !== 'all')
      teams.delete(teamId);
  if (teams.size === 0) return [];

  const userIds = JSON.stringify([
    ...new Set([...teams.values()].flatMap((t) => t.rows.map((r) => r.userId))),
  ]);
  const shownTeams = JSON.stringify([...teams.keys()]);
  const [aggregates, eventCounts] = await Promise.all([
    db
      .prepare(AGGREGATE)
      .bind(shownTeams, userIds, ...periodArgs)
      .all<AggregateRow>(),
    db
      .prepare(EVENT_COUNTS)
      .bind(shownTeams, ...periodArgs)
      .all<EventCountRow>(),
  ]);

  const counts = new Map<string, AttendanceCountsDto>();
  for (const a of aggregates.results)
    counts.set(`${a.team_id}|${a.type}|${a.user_id}`, {
      counted: a.counted,
      present: a.present,
      absent: a.absent,
      unanswered: a.unanswered,
    });
  const events = new Map<string, number>();
  for (const e of eventCounts.results)
    events.set(`${e.team_id}|${e.type}`, e.counted);

  return [...teams.entries()]
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'fr'))
    .map(([teamId, acc]) => ({
      team: { id: teamId, name: acc.name },
      trainings: events.get(`${teamId}|entrainement`) ?? 0,
      matches: events.get(`${teamId}|match`) ?? 0,
      rows: acc.rows
        .sort(
          (a, b) =>
            a.firstName.localeCompare(b.firstName, 'fr') ||
            a.lastName.localeCompare(b.lastName, 'fr') ||
            a.userId.localeCompare(b.userId),
        )
        .map((r): AttendanceRateRowDto => ({
          ...r,
          training: counts.get(`${teamId}|entrainement|${r.userId}`) ?? ZERO,
          match: counts.get(`${teamId}|match|${r.userId}`) ?? ZERO,
        })),
    }));
}
