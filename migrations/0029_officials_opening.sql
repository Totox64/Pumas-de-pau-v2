-- Migration 0029 — a validated match opens to the officials N days before it
-- starts (DF-010, DT-042). Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `open_lead_days` is 0..365, 0 = open at once. `opened_at` (UTC) is set once
-- and never cleared; the opening date itself is computed from the event start,
-- never stored.
--
-- Matches validated before this migration have been open to the officials
-- since their validation: they are marked so, and nothing is notified again.
--
-- Accepted risk: the deployment runs this before shipping the Worker. A need
-- validated by the previous code in between stays unopened: its answers are
-- refused until it opens, and the officials are then notified a second time.
-- Should the Worker deployment fail and last, set `opened_at = validated_at`
-- by hand on the matches validated since this migration.

ALTER TABLE match_officials ADD COLUMN open_lead_days INTEGER NOT NULL DEFAULT 15 CHECK (open_lead_days BETWEEN 0 AND 365);
ALTER TABLE match_officials ADD COLUMN opened_at TEXT NULL;

UPDATE match_officials SET opened_at = validated_at WHERE validated_at IS NOT NULL;

-- The Cron reads the matches that may still open, every minute. An empty or
-- locked requirement cannot: it stays out of the index until it changes.
CREATE INDEX idx_match_officials_unopened ON match_officials (event_id) WHERE validated_at IS NOT NULL AND opened_at IS NULL AND locked_at IS NULL AND (arbitres_count > 0 OR scoreurs_count > 0);
