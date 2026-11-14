-- Migration 0017 — password reset by a bureau-created link (DF-020, DT-059).
-- `password_reset_requests` holds the pending "forgotten password" request of
-- an account (one row per account). `password_reset_links` holds the one-shot
-- link the bureau created: only the SHA-256 hash of the token is stored, never
-- the token itself. Both rows disappear with the account. Applied by
-- wrangler/CI, never by Terraform (DT-003).

CREATE TABLE password_reset_requests (
  user_id      TEXT NOT NULL PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  requested_at TEXT NOT NULL
);

CREATE TABLE password_reset_links (
  user_id    TEXT NOT NULL PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
