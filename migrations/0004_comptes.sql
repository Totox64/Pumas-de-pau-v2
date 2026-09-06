-- Migration 0004 — comptes : identité obligatoire, rôles cumulables, équipes
-- (spec page comptes, 2026-09-06). DDL par recréation de `users` (SQLite ne
-- supporte pas DROP COLUMN avec CHECK) avec report des données. Frontière
-- DT-003 : jouée par wrangler/CI, jamais par Terraform. Données en UE (DT-006).
--
-- Rôles (DF-001 révisée) : liste de rôles INDÉPENDANTS et cumulables
-- (`joueur` / `coach` / `bureau-admin`), vide autorisée. Aucune hiérarchie.
-- Identité migrée : les comptes existants reçoivent des valeurs de
-- remplacement (`À compléter`, `1900-01-01`) à corriger dans la page comptes.

PRAGMA foreign_keys = OFF;

CREATE TABLE users_new (
  id                  TEXT    PRIMARY KEY NOT NULL,
  email               TEXT    NOT NULL UNIQUE,
  password_hash       TEXT    NOT NULL,
  password_salt       TEXT    NOT NULL,
  password_iterations INTEGER NOT NULL,
  first_name          TEXT    NOT NULL,                         -- donnée personnelle (RGPD)
  last_name           TEXT    NOT NULL,                         -- donnée personnelle
  birth_date          TEXT    NOT NULL,                         -- ISO YYYY-MM-DD ; âge dérivé à la lecture
  licence_number      INTEGER NULL,                             -- unique parmi les non-NULL (index partiel)
  category_id         TEXT    NULL REFERENCES categories (id),  -- catégorie de licence, libre
  player_id           TEXT    NULL REFERENCES players (id),     -- lien 0..1 vers la fiche joueur (réservé)
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO users_new (id, email, password_hash, password_salt, password_iterations,
                       first_name, last_name, birth_date, created_at, updated_at)
SELECT id, email, password_hash, password_salt, password_iterations,
       substr(email, 1, instr(email, '@') - 1),
       'À compléter',
       '1900-01-01',
       created_at, updated_at
FROM users;

CREATE TABLE user_roles (
  user_id TEXT NOT NULL REFERENCES users_new (id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('joueur', 'coach', 'bureau-admin')),
  PRIMARY KEY (user_id, role)
);

INSERT INTO user_roles (user_id, role)
SELECT id,
       CASE role
         WHEN 'membre-joueur' THEN 'joueur'
         WHEN 'coach-staff'   THEN 'coach'
         ELSE 'bureau-admin'
       END
FROM users;

CREATE TABLE user_teams (
  user_id TEXT NOT NULL REFERENCES users_new (id) ON DELETE CASCADE,
  team_id TEXT NOT NULL REFERENCES teams (id),
  PRIMARY KEY (user_id, team_id)
);

DROP INDEX IF EXISTS idx_users_email;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE UNIQUE INDEX idx_users_email ON users (email);
CREATE UNIQUE INDEX idx_users_licence ON users (licence_number)
  WHERE licence_number IS NOT NULL;
CREATE INDEX idx_user_roles_role ON user_roles (role);
CREATE INDEX idx_user_teams_team ON user_teams (team_id);

PRAGMA foreign_keys = ON;
