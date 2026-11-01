-- Migration 0015 — training series (DF-015, DT-052). Sessions of a series are
-- ordinary `events` rows sharing a `series_id`; no series table, no stored rule.
-- Existing rows stay outside any series (NULL). Applied by wrangler/CI, never by
-- Terraform (DT-003).

ALTER TABLE events ADD COLUMN series_id TEXT;
CREATE INDEX idx_events_series_starts ON events (series_id, starts_at);
