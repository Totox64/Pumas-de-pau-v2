-- Migration 0008 — validation of a match's officials facet, spec of
-- 2026-10-11 (DF-010, DT-042). Run by wrangler/CI, never by Terraform
-- (DT-003). Data in the EU (DT-006).
--
-- `match_officials` now carries its own validation ("facet" convention: a
-- facet's satellite table holds its data AND its validation):
-- - `validated_at`: UTC timestamp of the validation by an `officiel-admin`,
--   NULL = requirement still to validate (match invisible to officials);
-- - `validated_by`: trace of the validating account, never served to the
--   public nor to officials; a deleted account leaves the validation intact.
--
-- Backfill: existing matches were entered under the old rule (requirement
-- set by the coach/bureau) and are deemed validated at their creation — no
-- match disappears from the officials' view on deployment.

ALTER TABLE match_officials ADD COLUMN validated_at TEXT NULL;
ALTER TABLE match_officials ADD COLUMN validated_by TEXT NULL REFERENCES users (id) ON DELETE SET NULL;

UPDATE match_officials
SET validated_at = (SELECT created_at FROM events WHERE events.id = match_officials.event_id)
WHERE validated_at IS NULL;
