-- Migration 0020 — remove the player records (DF-022, DT-064).
-- Players are accounts: the legacy `players` table and the `users.player_id`
-- link to it are dropped. Applied by wrangler/CI, never by Terraform (DT-003).
--
-- SQLite cannot drop a column that carries a foreign key, so `users` is
-- rebuilt. Dropping a referenced table performs an implicit DELETE that fires
-- `ON DELETE CASCADE` and `SET NULL` on the tables referencing it, and
-- `defer_foreign_keys` does not suspend those actions. Every table that
-- references `users` is therefore copied to an `m20_` work table before the
-- DROP and restored afterwards; `match_officials.validated_by` (SET NULL) is
-- saved and re-applied. `players` is dropped last, once nothing references it.

PRAGMA defer_foreign_keys = true;

CREATE TABLE users_new (
  id                  TEXT    PRIMARY KEY NOT NULL,
  email               TEXT    NULL UNIQUE,
  password_hash       TEXT    NULL,
  password_salt       TEXT    NULL,
  password_iterations INTEGER NULL,
  first_name          TEXT    NOT NULL,
  last_name           TEXT    NOT NULL,
  birth_date          TEXT    NOT NULL,
  licence_number      INTEGER NULL,
  category_id         TEXT    NULL REFERENCES categories (id),
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  session_generation  INTEGER NOT NULL DEFAULT 0,
  CHECK (
    (email IS NULL) = (password_hash IS NULL)
    AND (email IS NULL) = (password_salt IS NULL)
    AND (email IS NULL) = (password_iterations IS NULL)
  )
);
INSERT INTO users_new (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number, category_id, created_at, updated_at, session_generation)
  SELECT id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number, category_id, created_at, updated_at, session_generation FROM users;

CREATE TABLE m20_user_roles AS SELECT * FROM user_roles;
CREATE TABLE m20_user_teams AS SELECT * FROM user_teams;
CREATE TABLE m20_user_played_teams AS SELECT * FROM user_played_teams;
CREATE TABLE m20_user_diplomas AS SELECT * FROM user_diplomas;
CREATE TABLE m20_user_parents AS SELECT * FROM user_parents;
CREATE TABLE m20_event_invitees AS SELECT * FROM event_invitees;
CREATE TABLE m20_password_reset_requests AS SELECT * FROM password_reset_requests;
CREATE TABLE m20_password_reset_links AS SELECT * FROM password_reset_links;
CREATE TABLE m20_push_subscriptions AS SELECT * FROM push_subscriptions;
CREATE TABLE m20_push_outbox AS SELECT * FROM push_outbox;
CREATE TABLE m20_event_official_responses AS SELECT * FROM event_official_responses;
CREATE TABLE m20_match_validators AS
  SELECT event_id, validated_by FROM match_officials WHERE validated_by IS NOT NULL;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE UNIQUE INDEX idx_users_email ON users (email);
CREATE UNIQUE INDEX idx_users_licence ON users (licence_number)
  WHERE licence_number IS NOT NULL;

INSERT INTO user_roles SELECT * FROM m20_user_roles;
INSERT INTO user_teams SELECT * FROM m20_user_teams;
INSERT INTO user_played_teams SELECT * FROM m20_user_played_teams;
INSERT INTO user_diplomas SELECT * FROM m20_user_diplomas;
INSERT INTO user_parents SELECT * FROM m20_user_parents;
INSERT INTO event_invitees SELECT * FROM m20_event_invitees;
INSERT INTO password_reset_requests SELECT * FROM m20_password_reset_requests;
INSERT INTO password_reset_links SELECT * FROM m20_password_reset_links;
INSERT INTO push_subscriptions SELECT * FROM m20_push_subscriptions;
INSERT INTO push_outbox SELECT * FROM m20_push_outbox;
INSERT INTO event_official_responses SELECT * FROM m20_event_official_responses;
UPDATE match_officials
  SET validated_by = (SELECT k.validated_by FROM m20_match_validators k WHERE k.event_id = match_officials.event_id)
  WHERE event_id IN (SELECT event_id FROM m20_match_validators);

DROP TABLE m20_user_roles;
DROP TABLE m20_user_teams;
DROP TABLE m20_user_played_teams;
DROP TABLE m20_user_diplomas;
DROP TABLE m20_user_parents;
DROP TABLE m20_event_invitees;
DROP TABLE m20_password_reset_requests;
DROP TABLE m20_password_reset_links;
DROP TABLE m20_push_subscriptions;
DROP TABLE m20_push_outbox;
DROP TABLE m20_event_official_responses;
DROP TABLE m20_match_validators;

DROP INDEX idx_players_team;
DROP TABLE players;
