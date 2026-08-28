# Base D1 (SQLite serverless, relationnel) — comptes, rôles, référentiel,
# contenu vitrine (DT-004). Localisation UE obligatoire (DT-006).
#
# Frontière DT-003 : Terraform déclare la base ; les MIGRATIONS de schéma
# (dossier migrations/) sont jouées par wrangler/CI, PAS par Terraform.
resource "cloudflare_d1_database" "main" {
  account_id = var.cloudflare_account_id
  name       = local.resource_names.d1_db

  # Résidence des données en UE (DT-006).
  primary_location_hint = var.data_location

  # Réplication de lecture DÉSACTIVÉE (DT-006) : pas de réplicas de lecture hors
  # de la région primaire (UE). Doit être défini EXPLICITEMENT : le provider
  # Cloudflare v5 envoie `read_replication = null` à l'UPDATE sinon, et l'API D1
  # rejette (« Invalid property: read_replication => Expected object, received
  # null », code 7400).
  read_replication = {
    mode = "disabled"
  }
}
