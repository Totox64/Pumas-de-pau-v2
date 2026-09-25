-- Migration 0006 — officiels (arbitres / scoreurs), spec du 2026-09-22
-- (DF-003 : chantiers officiels au MVP). Jouée par wrangler/CI, jamais par
-- Terraform (DT-003). Données en UE (DT-006).
--
-- 1. `user_roles` recréée pour élargir le CHECK aux rôles `officiel` et
--    `officiel-admin` (SQLite ne modifie pas un CHECK) : copie intégrale des
--    lignes, aucune perte. Aucune table ne référence `user_roles` : rien à
--    différer côté clés étrangères (voir README, « Clés étrangères sous D1 »).
-- 2. `user_diplomas` : diplômes d'un compte — donnée PERSONNELLE par jointure,
--    jamais servie au public. `expires_at` réservé (péremption future), ni lu
--    ni écrit par cette version.
-- 3. `team_official_defaults` : besoin par défaut d'une équipe (1:1 ; ligne
--    absente = pas de défaut), pré-rempli côté client dans le formulaire de
--    création d'un match ; le serveur enregistre le besoin reçu, sans copie.
-- 4. `match_officials` : besoin et verrou d'un match (1:1 avec `events` de
--    type match, satellite acté par DT-034 révisée). Rétro-rempli à 0 × 0.
-- 5. `event_official_responses` : réponse d'un officiel ; la PK (event, user)
--    impose UN SEUL poste par officiel et par match. `retained` n'a de sens
--    que verrouillé (posé/effacé avec `locked_at` par l'application).
--
-- Règle commune : `count = 0` ⇔ `min_level IS NULL` (CHECK).

CREATE TABLE user_roles_new (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('joueur', 'coach', 'officiel', 'officiel-admin', 'bureau-admin')),
  PRIMARY KEY (user_id, role)
);
INSERT INTO user_roles_new (user_id, role) SELECT user_id, role FROM user_roles;
DROP INDEX IF EXISTS idx_user_roles_role;
DROP TABLE user_roles;
ALTER TABLE user_roles_new RENAME TO user_roles;
CREATE INDEX idx_user_roles_role ON user_roles (role);

CREATE TABLE user_diplomas (
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  diploma    TEXT NOT NULL CHECK (diploma IN ('AF1', 'AF2', 'SF1', 'SF2', 'UC_REGLE')),
  expires_at TEXT NULL,                                          -- réservé : péremption (date propre au compte)
  PRIMARY KEY (user_id, diploma)
);
CREATE INDEX idx_user_diplomas_diploma ON user_diplomas (diploma);

CREATE TABLE team_official_defaults (
  team_id            TEXT    NOT NULL PRIMARY KEY REFERENCES teams (id) ON DELETE CASCADE,
  arbitres_count     INTEGER NOT NULL CHECK (arbitres_count >= 0),
  arbitres_min_level INTEGER NULL,
  scoreurs_count     INTEGER NOT NULL CHECK (scoreurs_count >= 0),
  scoreurs_min_level INTEGER NULL,
  CHECK ((arbitres_count = 0) = (arbitres_min_level IS NULL)),
  CHECK ((scoreurs_count = 0) = (scoreurs_min_level IS NULL))
);

CREATE TABLE match_officials (
  event_id           TEXT    NOT NULL PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
  arbitres_count     INTEGER NOT NULL DEFAULT 0 CHECK (arbitres_count >= 0),
  arbitres_min_level INTEGER NULL,
  scoreurs_count     INTEGER NOT NULL DEFAULT 0 CHECK (scoreurs_count >= 0),
  scoreurs_min_level INTEGER NULL,
  locked_at          TEXT    NULL,                                -- UTC ; non NULL = verrouillé
  CHECK ((arbitres_count = 0) = (arbitres_min_level IS NULL)),
  CHECK ((scoreurs_count = 0) = (scoreurs_min_level IS NULL))
);
INSERT INTO match_officials (event_id) SELECT id FROM events WHERE type = 'match';

CREATE TABLE event_official_responses (
  event_id   TEXT    NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,  -- donnée personnelle par jointure
  post       TEXT    NULL CHECK (post IN ('arbitre', 'scoreur')),      -- NULL si absent
  response   TEXT    NOT NULL CHECK (response IN ('present', 'absent')),
  retained   INTEGER NOT NULL DEFAULT 0 CHECK (retained IN (0, 1)),
  updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (event_id, user_id),
  CHECK ((response = 'present') = (post IS NOT NULL)),
  CHECK (retained = 0 OR response = 'present')
);
CREATE INDEX idx_event_official_responses_user ON event_official_responses (user_id);
