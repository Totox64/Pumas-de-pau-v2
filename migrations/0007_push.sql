-- Migration 0007 — socle de notifications push (Web Push), spec du 2026-09-25.
-- Jouée par wrangler/CI, jamais par Terraform (DT-003). Données en UE (DT-006) ;
-- le contenu des notifications est chiffré de bout en bout (RFC 8291).
--
-- `push_subscriptions` : un abonnement par navigateur/appareil. L'`endpoint`
-- (URL unique délivrée par le push service) est la clé primaire ; un
-- utilisateur porte N abonnements. La suppression d'un compte purge ses
-- abonnements (cascade). `p256dh`/`auth` : clés de chiffrement du navigateur.

CREATE TABLE push_subscriptions (
  endpoint   TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_push_subscriptions_user_id ON push_subscriptions (user_id);
