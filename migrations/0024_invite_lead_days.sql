-- Migration 0024 — the convocation lead time goes up to 365 days.
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `events.invite_lead_days` was bounded 0..30 by a CHECK declared with the
-- column (migration 0019); the bound is now 0..365 (0 = invite at once).
--
-- A column swap, not a rebuild of `events`: `events` is referenced by other
-- tables, the column is neither indexed nor named in any CHECK but its own,
-- and `events` is never dropped, so no cascade or SET NULL fires on the tables
-- that reference it. SQLite cannot alter a CHECK in place, so a new column
-- carries the widened CHECK, receives the values, then replaces the old one.
--
-- The attendance pass reads the launch on two partial index ranges, with no
-- date window: invites due (`invite_at`) and immediate ones (lead 0, by start).
-- Once `idx_events_launch_now` exists, its predicate names `invite_lead_days`:
-- a future swap of the column must drop that index first.
--
-- Before this migration, a lead-0 event was only launched once it started
-- within 30 days. Unlaunched series sessions saved at 0 and starting further
-- out keep that effective launch date (lead 30, invited 30 days before at the
-- same time) instead of all being launched by the first pass: a series is
-- never invited at once. One-off lead-0 events are left as they are: being
-- launched at once is what they were saved for. Club local "now" follows
-- migration 0019 (UTC + 2 h).

ALTER TABLE events ADD COLUMN invite_lead_days_new INTEGER NOT NULL DEFAULT 7 CHECK (invite_lead_days_new BETWEEN 0 AND 365);
UPDATE events SET invite_lead_days_new = invite_lead_days;
ALTER TABLE events DROP COLUMN invite_lead_days;
ALTER TABLE events RENAME COLUMN invite_lead_days_new TO invite_lead_days;

UPDATE events
SET invite_lead_days = 30,
    invite_at = date(substr(starts_at, 1, 10), '-30 days') || substr(starts_at, 11)
WHERE series_id IS NOT NULL
  AND invite_lead_days = 0
  AND launched_at IS NULL
  AND invitees_frozen_at IS NULL
  AND starts_at > strftime('%Y-%m-%dT%H:%M', 'now', '+2 hours', '+30 days');

DROP INDEX idx_events_unlaunched;
CREATE INDEX idx_events_launch_due ON events (invite_at) WHERE launched_at IS NULL AND invitees_frozen_at IS NULL;
CREATE INDEX idx_events_launch_now ON events (starts_at) WHERE launched_at IS NULL AND invitees_frozen_at IS NULL AND invite_lead_days = 0;
