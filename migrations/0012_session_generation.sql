-- Migration 0012 — session generation per account.
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `users.session_generation`: copied into each KV session at login and compared
-- by the auth middleware on every request; a session whose generation differs
-- from the account's is rejected. Existing accounts start at 0, like the KV
-- sessions issued before this column existed (no forced re-login at deploy).

ALTER TABLE users ADD COLUMN session_generation INTEGER NOT NULL DEFAULT 0;
