# Cloudflare Pages projects - two static Angular SPAs, one origin each
# (DT-002/007/024):
#   - `web`:  public showcase, served on `site_hostname`;
#   - `club`: club space (PWA), served on `club_hostname`.
#
# DT-003 boundary: Terraform declares the Pages PROJECTS (infra resources); the
# upload of built ARTIFACTS is handled by wrangler/CI, NOT by Terraform. We
# deliberately configure NO `source` (no Git build driven by Terraform):
# "direct upload" projects fed by CI.
resource "cloudflare_pages_project" "web" {
  account_id        = var.cloudflare_account_id
  name              = local.resource_names.pages_web
  production_branch = var.pages_production_branch
}

resource "cloudflare_pages_project" "club" {
  account_id        = var.cloudflare_account_id
  name              = local.resource_names.pages_club
  production_branch = var.pages_production_branch
}

# Custom domain of the showcase on its dedicated SAME-ORIGIN host
# `site_hostname` (DT-021/DT-024): binds the hostname to the Pages project on
# the Cloudflare side. DNS ROUTING is carried by `cloudflare_dns_record.site_pages`
# below (needed because of the existing wildcard, see its comment). The Worker
# route `${site_hostname}/api/*` (worker.tf) attaches to the same origin, so
# same-origin, no CORS.
# Gated by enable_custom_domains (domain provided by the club office).
resource "cloudflare_pages_domain" "web" {
  count = var.enable_custom_domains ? 1 : 0

  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.web.name
  name         = var.site_hostname

  # Hardening (F-US018-2): fails at PLAN time if custom domains are enabled
  # without a site host.
  lifecycle {
    precondition {
      condition     = var.site_hostname != ""
      error_message = "enable_custom_domains=true requires a non-empty `site_hostname` (dedicated same-origin host, DT-024)."
    }
  }
}

# Custom domain of the club space on its own same-origin host `club_hostname`.
resource "cloudflare_pages_domain" "club" {
  count = var.enable_custom_domains ? 1 : 0

  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.club.name
  name         = var.club_hostname

  lifecycle {
    precondition {
      condition     = var.club_hostname != "" && var.club_hostname != var.site_hostname
      error_message = "enable_custom_domains=true requires a non-empty `club_hostname` distinct from `site_hostname` (one origin per Pages project, DT-024)."
    }
    precondition {
      condition     = local.expected_club_hostname != var.site_hostname
      error_message = "`site_hostname` must contain a `pumasdepau` label: the showcase derives the club URL from it (clubUrlFor, DT-021) and would otherwise link to localhost."
    }
    precondition {
      condition     = var.club_hostname == local.expected_club_hostname
      error_message = "`club_hostname` must be `${local.expected_club_hostname}`: the showcase derives the club URL by inserting `club` before the `pumasdepau` label of its own host (clubUrlFor, DT-021)."
    }
  }
}

# SPECIFIC DNS records of the two hosts -> their Pages project.
#
# Target: the project's real pages.dev subdomain (`subdomain` attribute). On a
# new account Cloudflare may suffix it when the project name is already taken
# on pages.dev, so `<project>.pages.dev` is not assumed.
#
# Why explicit records: the zone `totoshomelab.com` carries a WILDCARD entry
# `*.totoshomelab.com` -> Cloudflare Tunnel. Without a MORE SPECIFIC record,
# `<host>/` would be caught by the wildcard and routed to the Tunnel (-> 404,
# the front is not served). A specific record wins over the wildcard, so the
# root is served by Pages. The Worker route `<host>/api/*` keeps priority at
# the edge for the API. `proxied = true` (orange cloud) is required for Pages
# to serve the custom domain and for the Worker route to apply. Affects
# neither the wildcard nor the Tunnel.
resource "cloudflare_dns_record" "site_pages" {
  count = var.enable_custom_domains ? 1 : 0

  zone_id = var.zone_id
  name    = var.site_hostname
  type    = "CNAME"
  content = cloudflare_pages_project.web.subdomain
  proxied = true
  ttl     = 1 # 1 = automatic (mandatory when proxied)
}

# Renamed from `app_pages` (single host) when the club host was introduced:
# keeps the existing record in state instead of destroying/recreating it.
moved {
  from = cloudflare_dns_record.app_pages
  to   = cloudflare_dns_record.site_pages
}

resource "cloudflare_dns_record" "club_pages" {
  count = var.enable_custom_domains ? 1 : 0

  zone_id = var.zone_id
  name    = var.club_hostname
  type    = "CNAME"
  content = cloudflare_pages_project.club.subdomain
  proxied = true
  ttl     = 1 # 1 = automatic (mandatory when proxied)
}
