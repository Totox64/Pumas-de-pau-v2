-- Migration 0021 — remove the player records (DF-022, DT-064).
-- Players are accounts: the legacy `players` table and the `users.player_id`
-- link to it are dropped. Applied by wrangler/CI, never by Terraform (DT-003).
--
-- A plain DROP COLUMN, not a rebuild of `users` (see migrations/README.md):
-- `player_id` is neither indexed nor named in a CHECK, its only constraint is
-- its own foreign key to `players`, which goes with it, and no table
-- references it. `users` is never dropped, so no cascade or SET NULL fires on
-- the tables that reference it. `players` is dropped last, once nothing
-- references it; no table holds a foreign key to it any more.

ALTER TABLE users DROP COLUMN player_id;
DROP INDEX idx_players_team;
DROP TABLE players;
