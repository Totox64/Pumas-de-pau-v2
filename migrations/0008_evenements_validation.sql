-- Migration 0008 — validation du volet officiels d'un match, spec du
-- 2026-10-11 (DF-010, DT-042). Jouée par wrangler/CI, jamais par Terraform
-- (DT-003). Données en UE (DT-006).
--
-- `match_officials` porte désormais sa propre validation (convention « volet » :
-- le satellite d'un volet porte ses données ET sa validation) :
-- - `validated_at` : horodatage UTC de la validation par un `officiel-admin`,
--   NULL = besoin encore à valider (match invisible des officiels) ;
-- - `validated_by` : trace du compte validateur, jamais servie au public ni
--   aux officiels ; un compte supprimé laisse la validation intacte.
--
-- Rétro-remplissage : les matchs existants ont été saisis sous l'ancienne
-- règle (besoin fixé par le coach/bureau) et sont réputés validés à leur
-- création — aucun match ne disparaît de la vue des officiels au déploiement.

ALTER TABLE match_officials ADD COLUMN validated_at TEXT NULL;
ALTER TABLE match_officials ADD COLUMN validated_by TEXT NULL REFERENCES users (id) ON DELETE SET NULL;

UPDATE match_officials
SET validated_at = (SELECT created_at FROM events WHERE events.id = match_officials.event_id)
WHERE validated_at IS NULL;
