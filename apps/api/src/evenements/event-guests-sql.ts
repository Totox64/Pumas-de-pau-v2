/**
 * Who is invited to an « Autre » event whose list is not frozen (DT-064): the
 * one place of the rule, shared by the list, the answer, the freeze and the
 * writes of the guests.
 *
 * - as a player: plays in a team of the event in `team` mode, or in one in
 *   `selection` mode with a row marked `as_player`;
 * - by role: holds an invited role.
 */

/** `live_other`: the unfrozen « Autre » events among one JSON array of ids. */
export const UNFROZEN_OTHER_EVENTS =
  "SELECT id FROM events WHERE id IN (SELECT value FROM json_each(?)) AND type = 'autre' AND invitees_frozen_at IS NULL";

/**
 * The CTEs `live_other (id)`, from `liveOther`, and `guests (event_id,
 * user_id, as_player)`: one row per person, `as_player = 1` as soon as they are
 * invited as a player. `amongUsers` (a subquery of account ids) narrows the
 * accounts computed; all of them without it.
 */
export const guestsCte = (liveOther: string, amongUsers?: string): string => `
live_other AS (${liveOther}),
guests AS (
  SELECT event_id, user_id, MAX(as_player) AS as_player FROM (
    SELECT et.event_id, upt.user_id, 1 AS as_player
    FROM live_other
    JOIN event_teams et ON et.event_id = live_other.id
    JOIN user_played_teams upt ON upt.team_id = et.team_id
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE (et.invitees_mode = 'team' OR EXISTS (
      SELECT 1 FROM event_invitees s
      WHERE s.event_id = et.event_id AND s.user_id = upt.user_id AND s.as_player = 1))
      ${amongUsers ? `AND upt.user_id IN (${amongUsers})` : ''}
    UNION ALL
    SELECT er.event_id, ur.user_id, 0
    FROM live_other
    JOIN event_roles er ON er.event_id = live_other.id
    JOIN user_roles ur ON ur.role = er.role
    ${amongUsers ? `WHERE ur.user_id IN (${amongUsers})` : ''}
  )
  GROUP BY event_id, user_id
)`;

/**
 * Unfrozen lists among one JSON array of ids: the rows of accounts that are not
 * guests any more go.
 */
export const DELETE_UNINVITED_GUESTS = `
WITH ${guestsCte(UNFROZEN_OTHER_EVENTS)}
DELETE FROM event_invitees
WHERE event_id IN (SELECT id FROM live_other)
  AND NOT EXISTS (
    SELECT 1 FROM guests g
    WHERE g.event_id = event_invitees.event_id AND g.user_id = event_invitees.user_id)`;

/** An « Autre » event of the row whose list still follows the accounts: unfrozen or upcoming. Binds `?2` = now (club time). */
const OPEN_OTHER_EVENT = `
    SELECT 1 FROM events e
    WHERE e.id = event_invitees.event_id AND e.type = 'autre'
      AND (e.invitees_frozen_at IS NULL OR e.starts_at > ?2)`;

/** `?1` plays in a team of the event of the row. */
const PLAYS_IN_EVENT = `
    SELECT 1 FROM event_teams et
    JOIN user_played_teams upt ON upt.team_id = et.team_id AND upt.user_id = ?1
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE et.event_id = event_invitees.event_id`;

/**
 * After the teams or roles of account `?1` changed, in this order. A row of an
 * account that plays in none of the teams no longer invites them as a player
 * (back in one later, they are not selected again).
 */
export const UNSELECT_FORMER_PLAYER_OF_OTHER_EVENTS = `
UPDATE event_invitees SET as_player = 0
WHERE user_id = ?1 AND as_player = 1
  AND EXISTS (${OPEN_OTHER_EVENT})
  AND NOT EXISTS (${PLAYS_IN_EVENT})`;

/** Then the rows of the events where no title is left go, answers included. */
export const PURGE_FORMER_GUEST_OF_OTHER_EVENTS = `
DELETE FROM event_invitees
WHERE user_id = ?1
  AND EXISTS (${OPEN_OTHER_EVENT})
  AND NOT EXISTS (
    SELECT 1 FROM event_roles er
    JOIN user_roles ur ON ur.role = er.role AND ur.user_id = ?1
    WHERE er.event_id = event_invitees.event_id)
  AND NOT EXISTS (${PLAYS_IN_EVENT}
      AND (event_invitees.as_player = 1 OR (et.invitees_mode = 'team' AND EXISTS (
        SELECT 1 FROM events e WHERE e.id = et.event_id AND e.invitees_frozen_at IS NULL))))`;
