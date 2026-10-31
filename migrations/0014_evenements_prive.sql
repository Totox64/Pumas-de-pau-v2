-- Migration 0014 — private flag of events (DF-014, DT-051). An event is public
-- by default (the showcase home page lists it); `is_private = 1` removes it
-- from the public listing. Existing rows stay public. Applied by wrangler/CI,
-- never by Terraform (DT-003).

ALTER TABLE events ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1));
