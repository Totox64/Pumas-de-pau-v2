-- Migration 0022 — expense reports (DF-023, DT-068).
-- Three new tables: the report, its expense lines, and the metadata of its
-- tickets (the files live in the private R2 prefix `expense-tickets/`).
-- Applied by wrangler/CI, never by Terraform (DT-003). Purely additive: no
-- existing table is touched.
--
-- Dates (`trip_date`, `paid_on`, `exported_on`) are club-local `YYYY-MM-DD`
-- strings; `created_at` / `updated_at` are UTC ISO instants. Amounts are
-- integer cents.
--
-- Names are copied (`payee_name`, `created_by_name`, `paid_by_name`) so that a
-- report outlives the accounts it mentions: deleting an account (or the
-- linked match) sets the link to NULL and keeps the report readable.
-- A team that carries a report cannot be deleted (no ON DELETE action).
--
-- Warning for a future rebuild of `users` or `events` (migrations/README.md):
-- `expense_reports` holds `SET NULL` columns on them (`payee_user_id`,
-- `created_by`, `paid_by`, `event_id`); the rebuild must save those columns
-- before the DROP and restore them afterwards.

CREATE TABLE expense_reports (
  id              TEXT NOT NULL PRIMARY KEY,                        -- UUID v4
  team_id         TEXT NOT NULL REFERENCES teams (id),
  event_id        TEXT NULL REFERENCES events (id) ON DELETE SET NULL,
  place           TEXT NOT NULL,
  trip_date       TEXT NOT NULL,                                    -- YYYY-MM-DD
  payee_user_id   TEXT NULL REFERENCES users (id) ON DELETE SET NULL,
  payee_name      TEXT NOT NULL,
  created_by      TEXT NULL REFERENCES users (id) ON DELETE SET NULL,
  created_by_name TEXT NOT NULL,
  total_cents     INTEGER NOT NULL CHECK (total_cents > 0),
  paid_on         TEXT NULL,                                        -- YYYY-MM-DD
  paid_by         TEXT NULL REFERENCES users (id) ON DELETE SET NULL,
  paid_by_name    TEXT NULL,
  exported_on     TEXT NULL,                                        -- YYYY-MM-DD
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((paid_on IS NULL) = (paid_by_name IS NULL))
);

CREATE INDEX idx_expense_reports_team ON expense_reports (team_id, trip_date);
CREATE INDEX idx_expense_reports_event ON expense_reports (event_id)
  WHERE event_id IS NOT NULL;

CREATE TABLE expense_report_lines (
  report_id    TEXT NOT NULL REFERENCES expense_reports (id) ON DELETE CASCADE,
  position     INTEGER NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('toll', 'rental', 'fuel', 'hotel', 'other')),
  other_label  TEXT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  comment      TEXT NULL,
  PRIMARY KEY (report_id, position),
  CHECK ((type = 'other') = (other_label IS NOT NULL))
);

CREATE TABLE expense_report_tickets (
  id         TEXT NOT NULL PRIMARY KEY,                             -- UUID v4, R2 key `expense-tickets/<id>.<format>`
  report_id  TEXT NOT NULL REFERENCES expense_reports (id) ON DELETE CASCADE,
  file_name  TEXT NOT NULL,
  format     TEXT NOT NULL CHECK (format IN ('jpg', 'png', 'webp', 'pdf')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_expense_report_tickets_report ON expense_report_tickets (report_id);
