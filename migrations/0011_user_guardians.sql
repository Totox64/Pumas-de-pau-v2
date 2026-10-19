-- Migration 0011 — parent / legal guardian contacts of minor accounts.
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `user_guardians`: 0 to 2 contacts per account (`position` 1 or 2), at least
-- a phone or an email each. Personal data of minors: never public, only the
-- account owner reads them (DT-006). Deleting an account removes its rows
-- (cascade); an hourly job purges the rows of accounts that came of age.

CREATE TABLE user_guardians (
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  position   INTEGER NOT NULL CHECK (position IN (1, 2)),
  first_name TEXT NOT NULL,
  last_name  TEXT NOT NULL,
  phone      TEXT,
  email      TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, position),
  CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
