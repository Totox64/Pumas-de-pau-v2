-- Migration 0019 — attendance at trainings and matches (DF-022, DT-064).
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `user_roles` is rebuilt to bring `joueur` back into its CHECK (SQLite cannot
-- alter a CHECK), like migration 0013 but without any filter: every row is
-- copied. No table references `user_roles`: no foreign key to defer.
--
-- Past events are frozen **without invitees** (no account held `joueur` at the
-- time); the 2 h offset on UTC covers daylight saving time without visible
-- effect. Upcoming events whose `invite_at` is due are launched by the first
-- pass of the Cron. Every instant is club local time `YYYY-MM-DDTHH:mm`.

CREATE TABLE user_roles_new (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('coach', 'officiel', 'officiel-admin', 'bureau-admin', 'joueur')),
  PRIMARY KEY (user_id, role)
);
INSERT INTO user_roles_new (user_id, role)
  SELECT user_id, role FROM user_roles;
DROP INDEX IF EXISTS idx_user_roles_role;
DROP TABLE user_roles;
ALTER TABLE user_roles_new RENAME TO user_roles;
CREATE INDEX idx_user_roles_role ON user_roles (role);

CREATE TABLE user_played_teams (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  team_id TEXT NOT NULL REFERENCES teams (id),
  PRIMARY KEY (user_id, team_id)
);
CREATE INDEX idx_user_played_teams_team ON user_played_teams (team_id);

ALTER TABLE events ADD COLUMN invite_lead_days INTEGER NOT NULL DEFAULT 7 CHECK (invite_lead_days BETWEEN 0 AND 30);
ALTER TABLE events ADD COLUMN invite_at TEXT;
ALTER TABLE events ADD COLUMN launched_at TEXT;
ALTER TABLE events ADD COLUMN reminder_at TEXT;
ALTER TABLE events ADD COLUMN reminder_sent_at TEXT;
ALTER TABLE events ADD COLUMN invitees_mode TEXT NOT NULL DEFAULT 'team' CHECK (invitees_mode IN ('team', 'selection'));
ALTER TABLE events ADD COLUMN invitees_frozen_at TEXT;
UPDATE events SET invite_at = date(substr(starts_at, 1, 10), '-7 days') || substr(starts_at, 11);
UPDATE events SET invitees_frozen_at = strftime('%Y-%m-%dT%H:%M', 'now', '+2 hours')
  WHERE starts_at <= strftime('%Y-%m-%dT%H:%M', 'now', '+2 hours');
CREATE INDEX idx_events_unlaunched ON events (starts_at) WHERE launched_at IS NULL;
CREATE INDEX idx_events_reminder_due ON events (reminder_at) WHERE reminder_sent_at IS NULL AND reminder_at IS NOT NULL;
CREATE INDEX idx_events_unfrozen ON events (starts_at) WHERE invitees_frozen_at IS NULL;

CREATE TABLE event_invitees (
  event_id     TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status       TEXT NULL CHECK (status IN ('present', 'absent')),
  set_by_coach INTEGER NOT NULL DEFAULT 0 CHECK (set_by_coach IN (0, 1)),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX idx_event_invitees_user ON event_invitees (user_id);
