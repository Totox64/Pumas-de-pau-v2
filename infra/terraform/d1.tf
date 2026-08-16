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
}
