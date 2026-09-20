# Convention de nommage des ressources Cloudflare — contrat `infra/naming.md`.
#
#   pumas-<ressource>[-<qualifieur>]-<env>
#
# Les noms ci-dessous sont construits à partir de `var.environment` (fourni par
# -var-file=<env>.tfvars) afin que chaque environnement (dev, staging, prod)
# réutilise le MÊME schéma (DT-008) sans dupliquer la config (DT-021).

locals {
  name_prefix = "pumas"
  env         = var.environment

  resource_names = {
    pages_web   = "${local.name_prefix}-web-${local.env}"         # pumas-web-dev / pumas-web-staging
    worker_api  = "${local.name_prefix}-api-${local.env}"         # pumas-api-dev / pumas-api-staging
    d1_db       = "${local.name_prefix}-db-${local.env}"          # pumas-db-dev / pumas-db-staging
    kv_sessions = "${local.name_prefix}-kv-sessions-${local.env}" # pumas-kv-sessions-dev / pumas-kv-sessions-staging
    kv_cache    = "${local.name_prefix}-kv-cache-${local.env}"    # pumas-kv-cache-dev / pumas-kv-cache-staging
    r2_media    = "${local.name_prefix}-media-${local.env}"       # pumas-media-dev / pumas-media-staging
  }
}
