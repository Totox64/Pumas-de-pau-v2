import { INVITABLE_ROLES } from '@pumas/shared-contracts';
import type {
  AttendancePersonDto,
  AttendancePlayerDto,
  AttendanceStatus,
  EventDto,
  EventType,
  InvitableRole,
  InviteesMode,
} from '@pumas/shared-contracts';
import {
  DELETE_UNINVITED_GUESTS,
  guestsCte,
} from '../evenements/event-guests-sql';
import { TeamRosterRepository } from '../referentiel/team-roster';
import type { InviteeRecord } from './invitees';

/** The `DueEvent` of an event already read. */
export function dueEventOf(event: EventDto): DueEvent {
  return {
    id: event.id,
    teamId: event.type === 'autre' ? null : event.teamId,
    type: event.type,
    startsAt: event.startsAt,
  };
}

/** A launched upcoming event, as the pass and the notifications read it. */
export interface DueEvent {
  readonly id: string;
  /** `null` for an « Autre » event. */
  readonly teamId: string | null;
  readonly type: EventType;
  readonly startsAt: string;
}

interface InviteeRow {
  event_id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  has_access: number;
  status: AttendanceStatus | null;
  set_by_coach: number;
  /** `null` outside « Autre » events. */
  as_player: number | null;
}

/**
 * Every list is passed as ONE JSON parameter (`json_each`), so a statement
 * never binds more than a handful of values whatever the list length (D1 caps
 * bound parameters at 100). Instants are club local time (`YYYY-MM-DDTHH:mm`).
 */
const LIST_INVITEES = `
WITH ev AS (
  SELECT id, team_id, type, invitees_mode, invitees_frozen_at FROM events
  WHERE id IN (SELECT value FROM json_each(?1))
), live AS (
  SELECT id, team_id FROM ev
  WHERE type <> 'autre' AND invitees_mode = 'team' AND invitees_frozen_at IS NULL
), ${guestsCte("SELECT id FROM ev WHERE type = 'autre' AND invitees_frozen_at IS NULL")}
SELECT live.id AS event_id, u.id AS user_id, u.first_name, u.last_name,
       u.email IS NOT NULL AS has_access, ei.status AS status,
       COALESCE(ei.set_by_coach, 0) AS set_by_coach, NULL AS as_player
FROM live
JOIN user_played_teams upt ON upt.team_id = live.team_id
JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
JOIN users u ON u.id = upt.user_id
LEFT JOIN event_invitees ei ON ei.event_id = live.id AND ei.user_id = u.id
UNION ALL
SELECT g.event_id, u.id, u.first_name, u.last_name,
       u.email IS NOT NULL, ei.status, COALESCE(ei.set_by_coach, 0), g.as_player
FROM guests g
JOIN users u ON u.id = g.user_id
LEFT JOIN event_invitees ei ON ei.event_id = g.event_id AND ei.user_id = u.id
UNION ALL
SELECT ei.event_id, u.id, u.first_name, u.last_name,
       u.email IS NOT NULL, ei.status, ei.set_by_coach,
       CASE WHEN ev.type = 'autre' THEN ei.as_player END
FROM ev
JOIN event_invitees ei ON ei.event_id = ev.id
JOIN users u ON u.id = ei.user_id
WHERE ev.invitees_frozen_at IS NOT NULL
   OR (ev.type <> 'autre' AND ev.invitees_mode <> 'team')`;

const ROWS_OF_EVENT = `
SELECT event_id, user_id, status FROM event_invitees
WHERE event_id = ? AND user_id IN (SELECT value FROM json_each(?))`;

const ROWS_OF_WINDOW = `
SELECT ei.event_id, ei.user_id, ei.status FROM event_invitees ei
JOIN events e ON e.id = ei.event_id
WHERE e.starts_at >= ? AND e.starts_at <= ?
  AND ei.user_id IN (SELECT value FROM json_each(?))`;

/** The accounts `?2` on the « Autre » events `?1`: the rows of those invited only. */
const OTHER_GUEST_ROWS = `
WITH ev AS (
  SELECT id, invitees_frozen_at FROM events
  WHERE id IN (SELECT value FROM json_each(?1)) AND type = 'autre'
), ${guestsCte(
  'SELECT id FROM ev WHERE invitees_frozen_at IS NULL',
  'SELECT value FROM json_each(?2)',
)}
SELECT g.event_id, g.user_id, ei.status FROM guests g
LEFT JOIN event_invitees ei ON ei.event_id = g.event_id AND ei.user_id = g.user_id
UNION ALL
SELECT ei.event_id, ei.user_id, ei.status FROM ev
JOIN event_invitees ei ON ei.event_id = ev.id
WHERE ev.invitees_frozen_at IS NOT NULL
  AND ei.user_id IN (SELECT value FROM json_each(?2))`;

const EVENTS_WITH_STATUSES = `
SELECT e.id FROM events e
WHERE e.launched_at IS NOT NULL AND e.starts_at >= ? AND e.starts_at <= ?
  AND EXISTS (
    SELECT 1 FROM event_invitees ei WHERE ei.event_id = e.id AND ei.status IS NOT NULL
  )`;

const SET_STATUS = `
INSERT INTO event_invitees (event_id, user_id, status, set_by_coach)
VALUES (?, ?, ?, ?)
ON CONFLICT (event_id, user_id) DO UPDATE SET
  status = excluded.status,
  set_by_coach = excluded.set_by_coach,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/**
 * A guest's answer, written only while the target is still invited (the rule
 * of `isInvited`: live team list while `team` and not frozen, else a row): a
 * coach removing the guest between the read and the write wins, the row is
 * never recreated.
 */
const ANSWER_AS_INVITEE = `
INSERT INTO event_invitees (event_id, user_id, status, set_by_coach)
SELECT e.id, ?, ?, 0 FROM events e
WHERE e.id = ? AND CASE
  WHEN e.invitees_mode = 'team' AND e.invitees_frozen_at IS NULL THEN EXISTS (
    SELECT 1 FROM user_played_teams upt
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE upt.team_id = e.team_id AND upt.user_id = ?)
  ELSE EXISTS (
    SELECT 1 FROM event_invitees ei WHERE ei.event_id = e.id AND ei.user_id = ?)
END
ON CONFLICT (event_id, user_id) DO UPDATE SET
  status = excluded.status,
  set_by_coach = 0,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/** Same for the guest of an « Autre » event (the rule of `guestsCte` while unfrozen, else a row). */
const ANSWER_AS_OTHER_GUEST = `
WITH ${guestsCte("SELECT id FROM events WHERE id = ?1 AND type = 'autre' AND invitees_frozen_at IS NULL")}
INSERT INTO event_invitees (event_id, user_id, status, set_by_coach)
SELECT e.id, ?2, ?3, 0 FROM events e
WHERE e.id = ?1 AND e.type = 'autre' AND CASE
  WHEN e.invitees_frozen_at IS NULL THEN EXISTS (
    SELECT 1 FROM guests g WHERE g.user_id = ?2)
  ELSE EXISTS (
    SELECT 1 FROM event_invitees ei WHERE ei.event_id = e.id AND ei.user_id = ?2)
END
ON CONFLICT (event_id, user_id) DO UPDATE SET
  status = excluded.status,
  set_by_coach = 0,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

const SET_MODE = 'UPDATE events SET invitees_mode = ? WHERE id = ?';
const DELETE_EMPTY_ROWS =
  'DELETE FROM event_invitees WHERE event_id = ? AND status IS NULL';
const DELETE_ROWS_OUTSIDE = `
DELETE FROM event_invitees
WHERE event_id = ? AND user_id NOT IN (SELECT value FROM json_each(?))`;
const INSERT_MISSING = `
INSERT OR IGNORE INTO event_invitees (event_id, user_id)
SELECT ?, value FROM json_each(?)`;

/** Sessions still open to a mode or a selection: not launched, not started, not frozen (history never changes). */
const NOT_LAUNCHED_SERIES_TAIL =
  'series_id = ? AND starts_at >= ? AND starts_at > ? AND launched_at IS NULL AND invitees_frozen_at IS NULL';
const SET_SERIES_MODE = `UPDATE events SET invitees_mode = ? WHERE ${NOT_LAUNCHED_SERIES_TAIL}`;
const DELETE_SERIES_EMPTY_ROWS = `
DELETE FROM event_invitees WHERE status IS NULL
  AND event_id IN (SELECT id FROM events WHERE ${NOT_LAUNCHED_SERIES_TAIL})`;
const DELETE_SERIES_ROWS_OUTSIDE = `
DELETE FROM event_invitees
WHERE event_id IN (SELECT id FROM events WHERE ${NOT_LAUNCHED_SERIES_TAIL})
  AND user_id NOT IN (SELECT value FROM json_each(?))`;
const INSERT_SERIES_MISSING = `
INSERT OR IGNORE INTO event_invitees (event_id, user_id)
SELECT e.id, j.value FROM events e, json_each(?) j
WHERE e.series_id = ? AND e.starts_at >= ? AND e.starts_at > ?
  AND e.launched_at IS NULL AND e.invitees_frozen_at IS NULL`;

const RESET_STATUSES = `
UPDATE event_invitees
SET status = NULL, set_by_coach = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE event_id IN (SELECT value FROM json_each(?))`;

/** Launched upcoming « Autre » events where `?1` is a guest, at most `?3`. */
const LAUNCHED_OTHER_INVITATIONS = `
WITH ${guestsCte("SELECT id FROM events WHERE type = 'autre' AND invitees_frozen_at IS NULL AND launched_at IS NOT NULL AND starts_at > ?2")}
SELECT e.id, e.starts_at FROM guests g
JOIN events e ON e.id = g.event_id
WHERE g.user_id = ?1
ORDER BY e.starts_at, e.id LIMIT ?3`;

const PLAYERS_OF_TEAMS = `
SELECT upt.team_id, u.id, u.first_name, u.last_name
FROM user_played_teams upt
JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
JOIN users u ON u.id = upt.user_id
WHERE upt.team_id IN (SELECT value FROM json_each(?))
ORDER BY u.first_name, u.last_name, u.id`;

const INVITED_ROLES_HELD = `
SELECT ur.user_id, ur.role FROM event_roles er
JOIN user_roles ur ON ur.role = er.role
WHERE er.event_id = ?`;

// Writes of the players of an « Autre » event (`?1` event, `?2` account ids).
const SET_TEAM_MODES =
  'UPDATE event_teams SET invitees_mode = ?3 WHERE event_id = ?1 AND team_id IN (SELECT value FROM json_each(?2))';
const SELECT_PLAYERS = `
INSERT INTO event_invitees (event_id, user_id, as_player)
SELECT ?1, value, 1 FROM json_each(?2) WHERE true
ON CONFLICT (event_id, user_id) DO UPDATE SET as_player = 1`;
const UNSELECT_PLAYERS = `
UPDATE event_invitees SET as_player = 0
WHERE event_id = ?1 AND user_id IN (SELECT value FROM json_each(?2))`;
/** Back to `team` mode: the mark stays only where another selection team reads it. */
const UNMARK_TEAM_PLAYERS = `${UNSELECT_PLAYERS}
  AND NOT EXISTS (
    SELECT 1 FROM event_teams et
    JOIN user_played_teams upt ON upt.team_id = et.team_id
    WHERE et.event_id = ?1 AND et.invitees_mode = 'selection'
      AND upt.user_id = event_invitees.user_id)`;
/** Frozen list: an unselected player leaves it, unless an invited role keeps them. */
const DELETE_UNSELECTED_FROZEN = `
DELETE FROM event_invitees
WHERE event_id = ?1 AND user_id IN (SELECT value FROM json_each(?2))
  AND NOT EXISTS (
    SELECT 1 FROM event_roles er
    JOIN user_roles ur ON ur.role = er.role
    WHERE er.event_id = ?1 AND ur.user_id = event_invitees.user_id)`;
/** What a choice of guests changes on the players of the managed teams. */
export interface OtherPlayersWrite {
  readonly mode: InviteesMode;
  readonly teamIds: readonly string[];
  readonly selected: readonly string[];
  readonly dropped: readonly string[];
  readonly frozen: boolean;
}

const LAUNCHED_UPCOMING = `
SELECT id, team_id, type, starts_at FROM events
WHERE team_id IN (SELECT value FROM json_each(?))
  AND launched_at IS NOT NULL AND starts_at > ? AND invitees_mode = 'team'
  AND invitees_frozen_at IS NULL
ORDER BY starts_at, id LIMIT ?`;

/**
 * SQL of `event_invitees` (the team players are read through
 * `TeamRosterRepository`, `referentiel/team-roster.ts`). Every method is ONE
 * statement (a batch for the two `replace*` methods): free tier, DT-002.
 * Tested on real SQLite (`attendance-sql.spec.ts`); the fake D1 of
 * `testing/fake-bindings.ts` also mirrors `ROWS_OF_EVENT`, `ROWS_OF_WINDOW`
 * and `EVENTS_WITH_STATUSES`, read by `routes/events.spec.ts`.
 */
export class AttendanceRepository {
  constructor(private readonly db: D1Database) {}

  /** Invitees of each event, live (team mode, not frozen) or stored rows. */
  async listInvitees(
    eventIds: readonly string[],
  ): Promise<Map<string, InviteeRecord[]>> {
    const lists = new Map<string, InviteeRecord[]>(
      eventIds.map((id) => [id, []]),
    );
    if (eventIds.length === 0) return lists;
    const { results } = await this.db
      .prepare(LIST_INVITEES)
      .bind(JSON.stringify(eventIds))
      .all<InviteeRow>();
    for (const row of results) {
      lists.get(row.event_id)?.push({
        userId: row.user_id,
        firstName: row.first_name,
        lastName: row.last_name,
        hasAccess: row.has_access === 1,
        status: row.status,
        setByCoach: row.set_by_coach === 1,
        ...(row.as_player === null ? {} : { asPlayer: row.as_player === 1 }),
      });
    }
    return lists;
  }

  async teamPlayers(teamId: string): Promise<AttendancePersonDto[]> {
    const accounts = await new TeamRosterRepository(this.db).accounts(teamId);
    return accounts.map((a) => ({
      userId: a.id,
      firstName: a.firstName,
      lastName: a.lastName,
    }));
  }

  /** The players of the teams, once each, with those of the teams they play in. */
  async playersOfTeams(
    teamIds: readonly string[],
  ): Promise<AttendancePlayerDto[]> {
    if (teamIds.length === 0) return [];
    const { results } = await this.db
      .prepare(PLAYERS_OF_TEAMS)
      .bind(JSON.stringify(teamIds))
      .all<{
        team_id: string;
        id: string;
        first_name: string;
        last_name: string;
      }>();
    const byId = new Map<string, AttendancePlayerDto & { teamIds: string[] }>();
    for (const row of results) {
      const player = byId.get(row.id) ?? {
        userId: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        teamIds: [],
      };
      player.teamIds.push(row.team_id);
      byId.set(row.id, player);
    }
    // In the order of `teamIds`, whatever the order of the rows.
    return [...byId.values()].map((player) => ({
      ...player,
      teamIds: teamIds.filter((id) => player.teamIds.includes(id)),
    }));
  }

  /** The invited roles each account holds on an event, in the contract order. */
  async invitedRolesHeld(
    eventId: string,
  ): Promise<Map<string, InvitableRole[]>> {
    const { results } = await this.db
      .prepare(INVITED_ROLES_HELD)
      .bind(eventId)
      .all<{ user_id: string; role: string }>();
    const held = new Map<string, InvitableRole[]>();
    for (const role of INVITABLE_ROLES)
      for (const row of results)
        if (row.role === role)
          held.set(row.user_id, [...(held.get(row.user_id) ?? []), role]);
    return held;
  }

  /** One batch: the modes of the managed teams (kept when frozen), then their players. */
  async replaceOtherPlayers(
    eventId: string,
    { mode, teamIds, selected, dropped, frozen }: OtherPlayersWrite,
  ): Promise<void> {
    const on = (sql: string, ids: readonly string[]) =>
      this.db.prepare(sql).bind(eventId, JSON.stringify(ids));
    const statements: D1PreparedStatement[] = [];
    if (!frozen)
      statements.push(
        this.db
          .prepare(SET_TEAM_MODES)
          .bind(eventId, JSON.stringify(teamIds), mode),
      );
    if (mode === 'selection' || frozen)
      statements.push(
        on(SELECT_PLAYERS, selected),
        on(UNSELECT_PLAYERS, dropped),
      );
    else statements.push(on(UNMARK_TEAM_PLAYERS, selected));
    statements.push(
      frozen
        ? on(DELETE_UNSELECTED_FROZEN, dropped)
        : this.db
            .prepare(DELETE_UNINVITED_GUESTS)
            .bind(JSON.stringify([eventId])),
    );
    await this.db.batch(statements);
  }

  /**
   * Status rows of `userIds`, event id then user id; one event, or the events
   * starting in `[from, to]`.
   */
  async rowsOf(
    userIds: readonly string[],
    scope: { eventId: string } | { from: string; to: string },
  ): Promise<Map<string, Map<string, AttendanceStatus | null>>> {
    const rows = new Map<string, Map<string, AttendanceStatus | null>>();
    if (userIds.length === 0) return rows;
    const ids = JSON.stringify(userIds);
    const statement =
      'eventId' in scope
        ? this.db.prepare(ROWS_OF_EVENT).bind(scope.eventId, ids)
        : this.db.prepare(ROWS_OF_WINDOW).bind(scope.from, scope.to, ids);
    const { results } = await statement.all<{
      event_id: string;
      user_id: string;
      status: AttendanceStatus | null;
    }>();
    for (const row of results) {
      const byUser = rows.get(row.event_id) ?? new Map();
      byUser.set(row.user_id, row.status);
      rows.set(row.event_id, byUser);
    }
    return rows;
  }

  /**
   * Like `rowsOf` for « Autre » events, where a row alone does not invite:
   * `userIds` who are guests, event id then user id.
   */
  async otherGuestRows(
    eventIds: readonly string[],
    userIds: readonly string[],
  ): Promise<Map<string, Map<string, AttendanceStatus | null>>> {
    const rows = new Map<string, Map<string, AttendanceStatus | null>>();
    if (eventIds.length === 0 || userIds.length === 0) return rows;
    const { results } = await this.db
      .prepare(OTHER_GUEST_ROWS)
      .bind(JSON.stringify(eventIds), JSON.stringify(userIds))
      .all<{
        event_id: string;
        user_id: string;
        status: AttendanceStatus | null;
      }>();
    for (const row of results) {
      const byUser = rows.get(row.event_id) ?? new Map();
      byUser.set(row.user_id, row.status);
      rows.set(row.event_id, byUser);
    }
    return rows;
  }

  /**
   * Launched events starting in `[from, to]` that hold at least one state,
   * started ones included (a started event moved ahead asks keep or reset).
   */
  async eventsWithStatuses(from: string, to: string): Promise<Set<string>> {
    const { results } = await this.db
      .prepare(EVENTS_WITH_STATUSES)
      .bind(from, to)
      .all<{ id: string }>();
    return new Set(results.map((r) => r.id));
  }

  async setStatus(
    eventId: string,
    userId: string,
    status: AttendanceStatus | null,
    byCoach: boolean,
  ): Promise<void> {
    await this.db
      .prepare(SET_STATUS)
      .bind(eventId, userId, status, byCoach ? 1 : 0)
      .run();
  }

  /** The answer of a guest (no coach mark); `false` when no longer invited, nothing written. */
  async answerAsInvitee(
    eventId: string,
    userId: string,
    status: AttendanceStatus,
    otherEvent = false,
  ): Promise<boolean> {
    const statement = otherEvent
      ? this.db.prepare(ANSWER_AS_OTHER_GUEST).bind(eventId, userId, status)
      : this.db
          .prepare(ANSWER_AS_INVITEE)
          .bind(userId, status, eventId, userId, userId);
    const { meta } = await statement.run();
    return meta.changes > 0;
  }

  /**
   * One batch: the mode (kept when `frozen`), the rows that leave, the rows
   * that enter. A live team list (`team`, not frozen) only drops rows without
   * a state; otherwise rows outside `inviteeIds` go, with their state.
   */
  async replaceInvitees(
    eventId: string,
    mode: InviteesMode,
    inviteeIds: readonly string[],
    frozen: boolean,
  ): Promise<void> {
    const ids = JSON.stringify(inviteeIds);
    const statements: D1PreparedStatement[] = [];
    if (!frozen) {
      statements.push(this.db.prepare(SET_MODE).bind(mode, eventId));
    }
    if (mode === 'team' && !frozen) {
      statements.push(this.db.prepare(DELETE_EMPTY_ROWS).bind(eventId));
    } else {
      statements.push(
        this.db.prepare(DELETE_ROWS_OUTSIDE).bind(eventId, ids),
        this.db.prepare(INSERT_MISSING).bind(eventId, ids),
      );
    }
    await this.db.batch(statements);
  }

  /**
   * Same on the sessions of a series from `fromStartsAt` on that are neither
   * launched, started at `nowLocal`, nor frozen.
   */
  async replaceSeriesInvitees(
    seriesId: string,
    fromStartsAt: string,
    mode: InviteesMode,
    inviteeIds: readonly string[],
    nowLocal: string,
  ): Promise<void> {
    await this.db.batch(
      this.seriesInviteesStatements(
        seriesId,
        fromStartsAt,
        mode,
        inviteeIds,
        nowLocal,
      ),
    );
  }

  /** The statements of `replaceSeriesInvitees`, for a caller batching them with others. */
  seriesInviteesStatements(
    seriesId: string,
    fromStartsAt: string,
    mode: InviteesMode,
    inviteeIds: readonly string[],
    nowLocal: string,
  ): D1PreparedStatement[] {
    const ids = JSON.stringify(inviteeIds);
    const tail = [seriesId, fromStartsAt, nowLocal] as const;
    const statements: D1PreparedStatement[] = [
      this.db.prepare(SET_SERIES_MODE).bind(mode, ...tail),
    ];
    if (mode === 'team') {
      statements.push(this.db.prepare(DELETE_SERIES_EMPTY_ROWS).bind(...tail));
    } else {
      statements.push(
        this.db.prepare(DELETE_SERIES_ROWS_OUTSIDE).bind(...tail, ids),
        this.db.prepare(INSERT_SERIES_MISSING).bind(ids, ...tail),
      );
    }
    return statements;
  }

  /** Clears status and coach mark of the rows of these events. */
  async resetStatuses(eventIds: readonly string[]): Promise<void> {
    await this.resetStatusesStatement(eventIds)?.run();
  }

  /** The statement of `resetStatuses`; `null` when there is nothing to clear. */
  resetStatusesStatement(
    eventIds: readonly string[],
  ): D1PreparedStatement | null {
    if (eventIds.length === 0) return null;
    return this.db.prepare(RESET_STATUSES).bind(JSON.stringify(eventIds));
  }

  /** Launched, upcoming, unfrozen « Autre » events inviting the account, at most `limit`. */
  async launchedOtherInvitations(
    userId: string,
    nowLocal: string,
    limit: number,
  ): Promise<DueEvent[]> {
    const { results } = await this.db
      .prepare(LAUNCHED_OTHER_INVITATIONS)
      .bind(userId, nowLocal, limit)
      .all<{ id: string; starts_at: string }>();
    return results.map((r) => ({
      id: r.id,
      teamId: null,
      type: 'autre',
      startsAt: r.starts_at,
    }));
  }

  /** Launched, upcoming, `team` mode, unfrozen events of the given teams, at most `limit`. */
  async launchedUpcomingOfTeams(
    teamIds: readonly string[],
    nowLocal: string,
    limit: number,
  ): Promise<DueEvent[]> {
    if (teamIds.length === 0) return [];
    const { results } = await this.db
      .prepare(LAUNCHED_UPCOMING)
      .bind(JSON.stringify(teamIds), nowLocal, limit)
      .all<{
        id: string;
        team_id: string;
        type: EventType;
        starts_at: string;
      }>();
    return results.map((r) => ({
      id: r.id,
      teamId: r.team_id,
      type: r.type,
      startsAt: r.starts_at,
    }));
  }
}
