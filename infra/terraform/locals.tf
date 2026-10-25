# Cloudflare resource naming convention - `infra/naming.md` contract.
#
#   pumas-<resource>[-<qualifier>]-<env>
#
# The names below are built from `var.environment` (provided by
# -var-file=<env>.tfvars) so that every environment (dev, staging, prod) reuses
# the SAME scheme (DT-008) without duplicating the config (DT-021).

locals {
  name_prefix = "pumas"
  env         = var.environment

  resource_names = {
    pages_web   = "${local.name_prefix}-web-${local.env}"         # pumas-web-dev / pumas-web-staging
    pages_club  = "${local.name_prefix}-club-${local.env}"        # pumas-club-dev / pumas-club-staging
    worker_api  = "${local.name_prefix}-api-${local.env}"         # pumas-api-dev / pumas-api-staging
    d1_db       = "${local.name_prefix}-db-${local.env}"          # pumas-db-dev / pumas-db-staging
    kv_sessions = "${local.name_prefix}-kv-sessions-${local.env}" # pumas-kv-sessions-dev / pumas-kv-sessions-staging
    kv_cache    = "${local.name_prefix}-kv-cache-${local.env}"    # pumas-kv-cache-dev / pumas-kv-cache-staging
    r2_media    = "${local.name_prefix}-media-${local.env}"       # pumas-media-dev / pumas-media-staging
  }

  # Club host derived from the showcase host with the showcase's `clubUrlFor`
  # rule (DT-021): `club` inserted right before the first `pumasdepau` label.
  # dev.pumasdepau.totoshomelab.com -> dev.club.pumasdepau.totoshomelab.com,
  # pumasdepau.com -> club.pumasdepau.com. No `pumasdepau` label -> unchanged.
  expected_club_hostname = replace(var.site_hostname, "/^((?:[^.]+\\.)*?)pumasdepau\\./", "$${1}club.pumasdepau.")
}
