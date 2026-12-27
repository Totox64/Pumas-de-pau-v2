/**
 * Statements of an update that starts or ends as an « Autre » event: its teams
 * and roles, then its guests (DT-064). Only the guests of a removed team or
 * role leave the list; the others keep their answer. They run in the batch of
 * `EventRepository.update`, after the event row itself is written.
 */
import { eventTeamIds } from '@pumas/shared-contracts';
import type {
  EventDto,
  EventInput,
  InvitableRole,
} from '@pumas/shared-contracts';
import { DELETE_UNINVITED_GUESTS } from './event-guests-sql';

/** Account of the row playing in one of the teams of the JSON array `?2`. */
const PLAYS_IN_REMOVED = `
    SELECT 1 FROM user_played_teams upt
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE upt.user_id = event_invitees.user_id
      AND upt.team_id IN (SELECT value FROM json_each(?2))`;

/** Account of the row playing in a team of event `?1`, whatever its type. */
const PLAYS_IN_EVENT = `
    SELECT 1 FROM user_played_teams upt
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE upt.user_id = event_invitees.user_id AND upt.team_id IN (
      SELECT team_id FROM event_teams WHERE event_id = ?1
      UNION SELECT team_id FROM events WHERE id = ?1)`;

/** Account of the row holding an invited role of event `?1`. */
const HOLDS_EVENT_ROLE = `
    SELECT 1 FROM event_roles er
    JOIN user_roles ur ON ur.role = er.role
    WHERE er.event_id = ?1 AND ur.user_id = event_invitees.user_id`;

const DELETE_TEAMS_OUTSIDE = `
DELETE FROM event_teams
WHERE event_id = ?1 AND team_id NOT IN (SELECT value FROM json_each(?2))`;
const DELETE_ROLES_OUTSIDE = `
DELETE FROM event_roles
WHERE event_id = ?1 AND role NOT IN (SELECT value FROM json_each(?2))`;
/** The team of a match or a training turned « Autre » keeps its mode. */
const KEEP_FORMER_TEAM =
  'INSERT INTO event_teams (event_id, team_id, invitees_mode) SELECT ?1, value, ?3 FROM json_each(?2)';
const ADD_TEAMS =
  "INSERT OR IGNORE INTO event_teams (event_id, team_id, invitees_mode) SELECT ?1, value, 'team' FROM json_each(?2)";
const ADD_ROLES =
  'INSERT OR IGNORE INTO event_roles (event_id, role) SELECT ?1, value FROM json_each(?2)';

/** The rows of a selection or a frozen list are those of players. */
const MARK_ALL_AS_PLAYERS =
  'UPDATE event_invitees SET as_player = 1 WHERE event_id = ?';

/** Frozen list: the players of the teams added, the accounts of the roles added. */
const INSERT_ADDED_PLAYERS = `
INSERT INTO event_invitees (event_id, user_id, as_player)
SELECT ?1, upt.user_id, 1 FROM user_played_teams upt
JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
WHERE upt.team_id IN (SELECT value FROM json_each(?2))
ON CONFLICT (event_id, user_id) DO UPDATE SET as_player = 1`;
const INSERT_ADDED_ROLE_HOLDERS = `
INSERT OR IGNORE INTO event_invitees (event_id, user_id)
SELECT ?1, user_id FROM user_roles
WHERE role IN (SELECT value FROM json_each(?2))`;

/** Frozen list: the guests of a removed team or role left with no title. */
const DELETE_REMOVED_GUESTS = `
DELETE FROM event_invitees
WHERE event_id = ?1
  AND (EXISTS (${PLAYS_IN_REMOVED})
    OR EXISTS (
      SELECT 1 FROM user_roles ur
      WHERE ur.user_id = event_invitees.user_id
        AND ur.role IN (SELECT value FROM json_each(?3))))
  AND NOT EXISTS (${HOLDS_EVENT_ROLE})
  AND NOT (as_player = 1 AND EXISTS (${PLAYS_IN_EVENT}))`;

/** Then those a role keeps are no longer players of the event. */
const UNMARK_REMOVED_PLAYERS = `
UPDATE event_invitees SET as_player = 0
WHERE event_id = ?1 AND EXISTS (${PLAYS_IN_REMOVED})
  AND NOT EXISTS (${PLAYS_IN_EVENT})`;

/** A frozen list moved ahead designates current guests again. */
const DELETE_FORMER_GUESTS = `
DELETE FROM event_invitees
WHERE event_id = ?1
  AND NOT EXISTS (${HOLDS_EVENT_ROLE})
  AND NOT (as_player = 1 AND EXISTS (${PLAYS_IN_EVENT}))`;

const UNMARK_FORMER_PLAYERS = `
UPDATE event_invitees SET as_player = 0
WHERE event_id = ?1 AND as_player = 1 AND NOT EXISTS (${PLAYS_IN_EVENT})`;

/** A match or a training follows its team: rows of its players only. */
const DELETE_NON_PLAYERS = `
DELETE FROM event_invitees
WHERE event_id = ?1 AND NOT EXISTS (${PLAYS_IN_EVENT})`;

/** Rows of guests by role alone: a match or a training has none. */
const DELETE_ROLE_ROWS =
  'DELETE FROM event_invitees WHERE event_id = ? AND as_player = 0';

const rolesOf = (event: EventDto | EventInput): readonly InvitableRole[] =>
  event.type === 'autre' ? event.roles : [];

export function otherUpdateStatements(
  db: D1Database,
  existing: EventDto,
  input: EventInput,
  list: {
    /** The list stays frozen once written. */
    readonly frozen: boolean;
    /** Start ahead of now once written. */
    readonly upcoming: boolean;
    /** Mode the rows are read with on a match or a training. */
    readonly teamMode: 'team' | 'selection';
  },
): D1PreparedStatement[] {
  const id = existing.id;
  const oldTeams = eventTeamIds(existing);
  const newTeams = input.type === 'autre' ? input.teamIds : [input.teamId];
  const oldRoles = rolesOf(existing);
  const newRoles = rolesOf(input);
  const without = <T>(all: readonly T[], out: readonly T[]) =>
    all.filter((item) => !out.includes(item));
  const removedTeams = JSON.stringify(without(oldTeams, newTeams));
  const removedRoles = JSON.stringify(without(oldRoles, newRoles));
  const on = (sql: string, ...values: unknown[]) =>
    db.prepare(sql).bind(id, ...values);
  const statements: D1PreparedStatement[] = [];
  const toOther = input.type === 'autre';

  if (
    existing.type !== 'autre' &&
    (existing.invitation.mode === 'selection' ||
      existing.invitation.frozenAt !== null)
  )
    statements.push(on(MARK_ALL_AS_PLAYERS));

  // A match or a training keeps its team on its own row: none left here.
  statements.push(
    on(DELETE_TEAMS_OUTSIDE, JSON.stringify(toOther ? newTeams : [])),
    on(DELETE_ROLES_OUTSIDE, JSON.stringify(newRoles)),
  );
  if (toOther) {
    if (existing.type !== 'autre' && newTeams.includes(existing.teamId))
      statements.push(
        on(
          KEEP_FORMER_TEAM,
          JSON.stringify([existing.teamId]),
          existing.invitation.mode,
        ),
      );
    statements.push(
      on(ADD_TEAMS, JSON.stringify(newTeams)),
      on(ADD_ROLES, JSON.stringify(newRoles)),
    );
  }

  if (list.frozen) {
    statements.push(
      on(INSERT_ADDED_PLAYERS, JSON.stringify(without(newTeams, oldTeams))),
      on(
        INSERT_ADDED_ROLE_HOLDERS,
        JSON.stringify(without(newRoles, oldRoles)),
      ),
      on(DELETE_REMOVED_GUESTS, removedTeams, removedRoles),
      on(UNMARK_REMOVED_PLAYERS, removedTeams),
    );
    if (!toOther) statements.push(on(DELETE_ROLE_ROWS));
    if (list.upcoming)
      statements.push(on(toOther ? DELETE_FORMER_GUESTS : DELETE_NON_PLAYERS));
  } else if (toOther) {
    statements.push(
      on(UNMARK_FORMER_PLAYERS),
      db.prepare(DELETE_UNINVITED_GUESTS).bind(JSON.stringify([id])),
    );
  } else {
    if (list.teamMode === 'selection') statements.push(on(DELETE_ROLE_ROWS));
    statements.push(on(DELETE_NON_PLAYERS));
  }
  return statements;
}
