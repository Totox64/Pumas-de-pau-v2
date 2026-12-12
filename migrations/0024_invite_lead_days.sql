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

ALTER TABLE events ADD COLUMN invite_lead_days_new INTEGER NOT NULL DEFAULT 7 CHECK (invite_lead_days_new BETWEEN 0 AND 365);
UPDATE events SET invite_lead_days_new = invite_lead_days;
ALTER TABLE events DROP COLUMN invite_lead_days;
ALTER TABLE events RENAME COLUMN invite_lead_days_new TO invite_lead_days;
