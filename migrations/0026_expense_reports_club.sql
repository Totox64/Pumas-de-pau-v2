-- Migration 0026 — Club expense reports: the team becomes optional (DF-023).
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- A report filed for the Club (no team) has `team_id` NULL and carries a
-- `purpose` instead of a place; its `place` is optional too. Team reports are
-- unchanged (team, place required, no purpose).
--
-- A column swap, not a rebuild of `expense_reports`: the table is referenced
-- by `expense_report_lines` and `expense_report_tickets` (ON DELETE CASCADE),
-- and dropping it would cascade-delete every line and ticket. SQLite cannot
-- relax a NOT NULL in place, so `place` and `team_id` are each replaced by a
-- nullable column that receives the values, then takes the old name.
--
-- `team_id` is indexed: `idx_expense_reports_team` is dropped first and
-- recreated last. `purpose` is added last, because its CHECK names `team_id`,
-- `place` and `event_id` and would block their DROP COLUMN. A future swap or
-- DROP of one of those columns must swap `purpose` first.
--
-- The CHECK is enforced by the database: a Club report has a purpose, a team
-- report has none and has a place, and a Club report has no match.

DROP INDEX idx_expense_reports_team;

ALTER TABLE expense_reports ADD COLUMN place_new TEXT NULL;
UPDATE expense_reports SET place_new = place;
ALTER TABLE expense_reports DROP COLUMN place;
ALTER TABLE expense_reports RENAME COLUMN place_new TO place;

ALTER TABLE expense_reports ADD COLUMN team_id_new TEXT NULL REFERENCES teams (id);
UPDATE expense_reports SET team_id_new = team_id;
ALTER TABLE expense_reports DROP COLUMN team_id;
ALTER TABLE expense_reports RENAME COLUMN team_id_new TO team_id;

ALTER TABLE expense_reports ADD COLUMN purpose TEXT NULL CHECK ((team_id IS NULL) = (purpose IS NOT NULL) AND (team_id IS NULL OR place IS NOT NULL) AND (team_id IS NOT NULL OR event_id IS NULL));

CREATE INDEX idx_expense_reports_team ON expense_reports (team_id, trip_date);
