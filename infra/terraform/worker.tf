# Single Hono Worker (`pumas-api-<env>`, DT-011) - Terraform footprint.
#
# DT-003 / Cloudflare provider TENSION (recorded in DT-018, realigned in DT-024):
# The provider cannot declare an "empty" Worker: the `cloudflare_workers_script`
# resource REQUIRES the script content, and deploying the Worker CODE through
# Terraform would violate DT-003. The Worker SCRIPT/SERVICE is therefore owned
# exclusively by WRANGLER/CI (deployment + bindings via wrangler.toml).
#
# SAME-ORIGIN TOPOLOGY (DT-021/DT-024), TWO HOSTS: each front (Pages, cf.
# pages.tf) owns a dedicated host - `site_hostname` (showcase) and
# `club_hostname` (club space) - and the API is mounted as a PATH ROUTE under
# each of these origins (`<host>/api/*`) through `cloudflare_workers_route`, not
# through a separate custom domain (abandoned cross-origin model). Hence
# `apiBaseUrl='/api'` stays relative on both hosts, the session cookie stays
# host-only `SameSite=Lax` and there is NO CORS (DT-021).
#
# The Worker's Terraform footprint is thus limited to its ROUTING
# INFRASTRUCTURE: one route per host attaching the `pumas-api-<env>` service to
# `/api/*`. The service name appears here (`infra/naming.md` contract) without
# Terraform managing the code (DT-003 respected).
#
# DNS: each host has an explicit proxied CNAME record declared in pages.tf
# (`site_pages` / `club_pages`), required because of the existing wildcard ->
# Tunnel; the routes attach to those proxied origins.
#
# Attachment gated by enable_custom_domains (domain = escalation). The
# referenced service must exist (deployed by wrangler) BEFORE these resources
# are applied - see README, apply order.
resource "cloudflare_workers_route" "api_site" {
  count = var.enable_custom_domains ? 1 : 0

  zone_id = var.zone_id
  pattern = "${var.site_hostname}/api/*"
  script  = local.resource_names.worker_api

  # Hardening (F-US018-2): fails at PLAN time, not APPLY time, if same-origin
  # attachment is enabled without its mandatory inputs.
  lifecycle {
    precondition {
      condition     = var.zone_id != "" && var.site_hostname != ""
      error_message = "enable_custom_domains=true requires non-empty `zone_id` AND `site_hostname` (route ${var.site_hostname}/api/*, DT-024)."
    }
  }
}

# Renamed from `api` (single host) when the club host was introduced: keeps the
# existing route in state instead of destroying/recreating it.
moved {
  from = cloudflare_workers_route.api
  to   = cloudflare_workers_route.api_site
}

resource "cloudflare_workers_route" "api_club" {
  count = var.enable_custom_domains ? 1 : 0

  zone_id = var.zone_id
  pattern = "${var.club_hostname}/api/*"
  script  = local.resource_names.worker_api

  lifecycle {
    precondition {
      condition     = var.zone_id != "" && var.club_hostname != ""
      error_message = "enable_custom_domains=true requires non-empty `zone_id` AND `club_hostname` (route ${var.club_hostname}/api/*, DT-024)."
    }
  }
}
