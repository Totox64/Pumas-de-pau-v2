-- Migration 0010 — diploma validity and obtained date, spec of 2026-10-16
-- (DF-011, DT-044). Run by wrangler/CI, never by Terraform (DT-003). Data in
-- the EU (DT-006).
--
-- 1. `diplomas`: the FFBS diploma list (acts as the enum of diploma codes)
--    with its validity duration in years, NULL = never expires. Seeded with
--    the fourteen codes of the contract and the known FFBS durations; the
--    `officiel-admin` adjusts them afterwards.
-- 2. `user_diplomas` rebuilt (SQLite cannot alter a constraint in place):
--    `diploma` becomes a foreign key to `diplomas (code)`, `obtained_at`
--    (`YYYY-MM-DD`, NULL = not entered) is added, the never-used `expires_at`
--    is dropped (validity is computed at read time, never stored). Existing
--    rows are copied with no obtained date (nothing invented); `AF2` rows
--    become `AF2_B` (stakeholder decision: baseball club). The table is not
--    referenced, but deferring foreign keys keeps the rebuild safe (see
--    README, "Clés étrangères sous D1").

CREATE TABLE diplomas (
  code           TEXT PRIMARY KEY CHECK (code IN ('UC_REGLE','AJ','AF1','AF2_B','AF2_S','AF3_B','AF3_S','AI','SF1','SF2','OS','DFA','EF1','CQP')),
  validity_years INTEGER NULL CHECK (validity_years IS NULL OR validity_years >= 1)
);
INSERT INTO diplomas (code, validity_years) VALUES
  ('UC_REGLE', 2), ('AJ', 4), ('AF1', NULL), ('AF2_B', NULL), ('AF2_S', NULL), ('AF3_B', NULL), ('AF3_S', NULL),
  ('AI', 3), ('SF1', NULL), ('SF2', NULL), ('OS', NULL), ('DFA', 4), ('EF1', 4), ('CQP', NULL);

PRAGMA defer_foreign_keys = true;
CREATE TABLE user_diplomas_new (
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  diploma     TEXT NOT NULL REFERENCES diplomas (code),
  obtained_at TEXT NULL,
  PRIMARY KEY (user_id, diploma)
);
INSERT INTO user_diplomas_new (user_id, diploma)
  SELECT user_id, CASE diploma WHEN 'AF2' THEN 'AF2_B' ELSE diploma END FROM user_diplomas;
DROP TABLE user_diplomas;
ALTER TABLE user_diplomas_new RENAME TO user_diplomas;
CREATE INDEX idx_user_diplomas_diploma ON user_diplomas (diploma);
