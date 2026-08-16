# Convention de nommage des ressources Cloudflare — contrat `infra/naming.md`.
#
#   pumas-<ressource>[-<qualifieur>]-<env>
#
# Les noms ci-dessous sont construits à partir de `var.environment` (défaut
# `sandbox`) afin qu'un futur environnement `prod` réutilise le MÊME schéma
# (DT-008) sans dupliquer la config. Avec la valeur par défaut, ils produisent
# EXACTEMENT les noms gravés dans `infra/naming.md`.

locals {
  name_prefix = "pumas"
  env         = var.environment

  resource_names = {
    pages_web   = "${local.name_prefix}-web-${local.env}"         # pumas-web-sandbox
    worker_api  = "${local.name_prefix}-api-${local.env}"         # pumas-api-sandbox
    d1_db       = "${local.name_prefix}-db-${local.env}"          # pumas-db-sandbox
    kv_sessions = "${local.name_prefix}-kv-sessions-${local.env}" # pumas-kv-sessions-sandbox
    kv_cache    = "${local.name_prefix}-kv-cache-${local.env}"    # pumas-kv-cache-sandbox
    r2_media    = "${local.name_prefix}-media-${local.env}"       # pumas-media-sandbox
  }
}
