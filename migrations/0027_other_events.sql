-- Migration 0027 — « Autre » events (DF-022, DT-034).
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- An « Autre » event has no team of its own: `events.team_id` becomes
-- nullable and is NULL exactly for that type; its teams and invited roles live
-- in `event_teams` and `event_roles`. Matches and trainings never write them.
--
-- Two column swaps, not a rebuild of `events` (see README): `team_id` first,
-- because the CHECK of the new `type` column names it and a column named in a
-- CHECK cannot be dropped. `team_id` is indexed: its index goes and comes back.

ALTER TABLE events ADD COLUMN team_id_new TEXT REFERENCES teams (id);
UPDATE events SET team_id_new = team_id;
DROP INDEX idx_events_team_starts;
ALTER TABLE events DROP COLUMN team_id;
ALTER TABLE events RENAME COLUMN team_id_new TO team_id;
CREATE INDEX idx_events_team_starts ON events (team_id, starts_at);

-- The default only satisfies ADD COLUMN: every write names the type.
ALTER TABLE events ADD COLUMN type_new TEXT NOT NULL DEFAULT 'entrainement'
  CHECK (type_new IN ('match', 'entrainement', 'autre'))
  CHECK ((type_new = 'autre') = (team_id IS NULL));
UPDATE events SET type_new = type;
ALTER TABLE events DROP COLUMN type;
ALTER TABLE events RENAME COLUMN type_new TO type;

CREATE TABLE event_teams (
  event_id      TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  team_id       TEXT NOT NULL REFERENCES teams (id),
  invitees_mode TEXT NOT NULL DEFAULT 'team' CHECK (invitees_mode IN ('team', 'selection')),
  PRIMARY KEY (event_id, team_id)
);
CREATE INDEX idx_event_teams_team ON event_teams (team_id);

-- Table-level CHECK: the inline `role TEXT NOT NULL CHECK (...)` form is the
-- one that defines the account roles of `user_roles` (every role of the
-- contract); this list is narrower, `joueur` is never invited by role.
CREATE TABLE event_roles (
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  role     TEXT NOT NULL,
  PRIMARY KEY (event_id, role),
  CHECK (role IN ('coach', 'officiel', 'officiel-admin', 'bureau-admin'))
);
CREATE INDEX idx_event_roles_role ON event_roles (role);

-- 1 = the row invites its account as a player; 0 = it only holds the answer of
-- someone invited by role. Read and written by « Autre » events only.
ALTER TABLE event_invitees ADD COLUMN as_player INTEGER NOT NULL DEFAULT 0 CHECK (as_player IN (0, 1));
