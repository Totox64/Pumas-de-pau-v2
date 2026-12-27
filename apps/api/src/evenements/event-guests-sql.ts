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
 * invited as a player.
 */
export const guestsCte = (liveOther: string): string => `
live_other AS (${liveOther}),
guests AS (
  SELECT event_id, user_id, MAX(as_player) AS as_player FROM (
    SELECT et.event_id, upt.user_id, 1 AS as_player
    FROM live_other
    JOIN event_teams et ON et.event_id = live_other.id
    JOIN user_played_teams upt ON upt.team_id = et.team_id
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE et.invitees_mode = 'team' OR EXISTS (
      SELECT 1 FROM event_invitees s
      WHERE s.event_id = et.event_id AND s.user_id = upt.user_id AND s.as_player = 1)
    UNION ALL
    SELECT er.event_id, ur.user_id, 0
    FROM live_other
    JOIN event_roles er ON er.event_id = live_other.id
    JOIN user_roles ur ON ur.role = er.role
  )
  GROUP BY event_id, user_id
)`;
