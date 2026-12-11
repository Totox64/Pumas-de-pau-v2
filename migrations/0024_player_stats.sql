-- Migration 0024 — player statistics read from the federation site
-- (DF-025, DT-072).
-- Applied by wrangler/CI, never by Terraform (DT-003).
--
-- `followed_championships`: championships a team follows, one row per pasted
-- team page. `site_player_matches`: site rows linked to club accounts (one
-- account per row, one row per account in a championship). `match_rejections`
-- and `match_spellings`: coach corrections of the matching. `stats_snapshots`:
-- normalized copies of the site answers (payload NULL = failure without copy;
-- `retry_after` pauses new calls); purged by the hourly Cron.

CREATE TABLE followed_championships (
  id           TEXT PRIMARY KEY,
  team_id      TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  event_slug   TEXT NOT NULL,
  wbsc_team_id TEXT NOT NULL,
  name         TEXT NOT NULL,
  team_name    TEXT NOT NULL,
  season       TEXT NOT NULL,
  fed_id       TEXT,
  event_id     TEXT,
  level        TEXT,
  created_at   TEXT NOT NULL,
  UNIQUE (team_id, event_slug, wbsc_team_id)
);
CREATE INDEX idx_followed_championships_team ON followed_championships (team_id);

CREATE TABLE site_player_matches (
  championship_id  TEXT NOT NULL REFERENCES followed_championships (id) ON DELETE CASCADE,
  site_row_id      TEXT NOT NULL,
  user_id          TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  origin           TEXT NOT NULL CHECK (origin IN ('auto', 'manual')),
  site_first_name  TEXT NOT NULL,
  site_last_name   TEXT NOT NULL,
  birth_year       INTEGER,
  global_player_id TEXT,
  PRIMARY KEY (championship_id, site_row_id),
  UNIQUE (championship_id, user_id)
);
CREATE INDEX idx_site_player_matches_user ON site_player_matches (user_id);

CREATE TABLE match_rejections (
  championship_id TEXT NOT NULL REFERENCES followed_championships (id) ON DELETE CASCADE,
  site_row_id     TEXT NOT NULL,
  user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (championship_id, site_row_id, user_id)
);

-- birth_year 0 = unknown.
CREATE TABLE match_spellings (
  team_id    TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  name_key   TEXT NOT NULL,
  birth_year INTEGER NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (team_id, name_key, birth_year)
);

CREATE TABLE stats_snapshots (
  key             TEXT PRIMARY KEY,
  championship_id TEXT REFERENCES followed_championships (id) ON DELETE CASCADE,
  user_id         TEXT REFERENCES users (id) ON DELETE CASCADE,
  payload         TEXT,
  fetched_at      TEXT NOT NULL,
  retry_after     TEXT
);
CREATE INDEX idx_stats_snapshots_fetched_at ON stats_snapshots (fetched_at);
