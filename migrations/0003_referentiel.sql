-- Migration 0003 — référentiel commun catégories / équipes / joueurs (US002-BACK).
--
-- Source de données unique du MVP (US-002) : catégories → équipes → joueurs.
-- DDL **additif** uniquement (ne casse pas 0001/0002). Frontière DT-003 :
-- migration jouée par wrangler/CI, jamais par Terraform. Données en UE (DT-004/006).
--
-- RGPD / US-010 (DT-006) : la table `players` porte des **données personnelles**
-- (prénom, nom, date de naissance). Le **statut mineur n'est PAS stocké** : il est
-- **dérivé de `birth_date` à la lecture** (âge < 18) côté API — un booléen figé
-- dériverait dans le temps. Le cloisonnement et la **projection publique
-- « zéro donnée mineur »** sont appliqués **côté API** (middleware + projection),
-- jamais en base : ces données ne sont jamais servies au cercle `public`.
--
-- Rattachement joueur ↔ équipe (CA2 US-002) : matérialisé par une **FK
-- `team_id` sur `players`** (choix YAGNI — le plus simple satisfaisant « le joueur
-- apparaît dans l'effectif sans re-saisie »). Le roster multi-équipes (US-008)
-- pourra introduire une table de liaison ultérieurement sans casser l'existant.

CREATE TABLE categories (
  id         TEXT NOT NULL PRIMARY KEY,                          -- UUID v4
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE teams (
  id          TEXT NOT NULL PRIMARY KEY,                         -- UUID v4
  category_id TEXT NOT NULL REFERENCES categories (id),          -- équipe rattachée à une catégorie
  name        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE players (
  id         TEXT NOT NULL PRIMARY KEY,                          -- UUID v4
  first_name TEXT NOT NULL,                                      -- donnée personnelle (RGPD)
  last_name  TEXT NOT NULL,                                      -- donnée personnelle (RGPD)
  birth_date TEXT NOT NULL,                                      -- donnée personnelle ISO YYYY-MM-DD ; mineur dérivé à la lecture
  team_id    TEXT REFERENCES teams (id),                         -- rattachement d'équipe (NULL = non affecté)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Accès effectif d'une équipe (roster) : lecture par team_id.
CREATE INDEX idx_teams_category ON teams (category_id);
CREATE INDEX idx_players_team ON players (team_id);
