-- Migration 0002 — socle d'identité & droits (US001-BACK).
--
-- Crée la table `users` : identité (email), secret haché **PBKDF2** (hash + sel
-- + itérations, DT-012) et **rôle = cercle connecté** (DF-001). Ne casse pas
-- `0001_init` (baseline vide) — DDL additif uniquement.
--
-- Cloisonnement RGPD (US-010 / DT-006) : ces données personnelles ne sont
-- jamais servies au cercle `public` ; l'accès est filtré côté API (middleware).
--
-- Cercle `public` = état **non authentifié** (absence de session) : il n'est
-- donc **pas** stocké ici. Un compte porte l'un des 3 cercles connectés ;
-- défaut `membre-joueur` à l'auto-inscription (DT-005), le `bureau-admin`
-- attribue ensuite `coach-staff` / `bureau-admin`.
--
-- Sessions : stockées en **KV** (`SESSIONS`, DT-004/DT-005), pas en D1.
-- Frontière DT-003 : migration jouée par wrangler/CI, jamais par Terraform.

CREATE TABLE users (
  id                  TEXT    PRIMARY KEY NOT NULL,          -- UUID v4
  email               TEXT    NOT NULL UNIQUE,               -- normalisé en minuscules côté API
  password_hash       TEXT    NOT NULL,                      -- clé dérivée PBKDF2 (base64)
  password_salt       TEXT    NOT NULL,                      -- sel par utilisateur (base64)
  password_iterations INTEGER NOT NULL,                      -- itérations PBKDF2 (paramètre migrable)
  role                TEXT    NOT NULL DEFAULT 'membre-joueur'
                              CHECK (role IN ('membre-joueur', 'coach-staff', 'bureau-admin')),
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Recherche par email à la connexion (email déjà UNIQUE, index explicite pour
-- documenter l'accès et garantir la casse normalisée côté API).
CREATE UNIQUE INDEX idx_users_email ON users (email);
