-- Migration 0005 — événements sportifs (matchs / entraînements), spec du
-- 2026-09-21 (DF-003 : l'entité Matchs = événement de type `match`).
-- Purement additive. Jouée par wrangler/CI, jamais par Terraform (DT-003).
-- Données en UE (DT-006). Aucune donnée personnelle dans cette table.
--
-- Dates d'événement en HEURE LOCALE du club sans fuseau (`YYYY-MM-DDTHH:mm`,
-- Europe/Paris implicite) : un entraînement « 18:00 » reste 18:00 quel que
-- soit le changement d'heure ; tri lexicographique direct. `created_at` /
-- `updated_at` restent en UTC comme les autres tables.
--
-- Extensibilité par type : table unique ; les futurs champs propres aux
-- matchs arrivent par migration (colonnes NULL) + membre d'union du contrat.

CREATE TABLE events (
  id         TEXT NOT NULL PRIMARY KEY,                          -- UUID v4
  team_id    TEXT NOT NULL REFERENCES teams (id),                -- équipe concernée
  type       TEXT NOT NULL CHECK (type IN ('match', 'entrainement')),
  title      TEXT NULL,                                          -- titre libre
  starts_at  TEXT NOT NULL,                                      -- YYYY-MM-DDTHH:mm, heure locale
  ends_at    TEXT NOT NULL,                                      -- idem, > starts_at
  meeting_at TEXT NULL,                                          -- idem, <= starts_at
  location   TEXT NULL,                                          -- lieu, texte libre
  notes      TEXT NULL,                                          -- consignes libres
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_events_team_starts ON events (team_id, starts_at);
CREATE INDEX idx_events_starts ON events (starts_at);
