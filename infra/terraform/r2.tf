# Bucket R2 — médias & assets lourds (images vitrine, etc. — DT-004).
# Localisation UE (DT-006).
#
# Note free tier (DT-002) : R2 dispose d'un free tier (stockage + opérations
# plafonnés) mais nécessite l'ACTIVATION de R2 sur le compte (action gratuite,
# à faire par l'humain avant apply). Aucun quota payant engagé par la seule
# déclaration du bucket.
resource "cloudflare_r2_bucket" "media" {
  account_id = var.cloudflare_account_id
  name       = local.resource_names.r2_media
  location   = var.data_location
}
