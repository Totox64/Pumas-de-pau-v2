# Projet Cloudflare Pages — front SPA Angular servi en statique (DT-002/007).
#
# Frontière DT-003 : Terraform déclare le PROJET Pages (ressource d'infra) ;
# le déploiement des ARTEFACTS buildés (upload) relève de wrangler/CI, PAS de
# Terraform. On ne configure donc volontairement AUCUN `source` (pas de build
# Git piloté par Terraform) : projet en "direct upload", alimenté par la CI.
resource "cloudflare_pages_project" "web" {
  account_id        = var.cloudflare_account_id
  name              = local.resource_names.pages_web
  production_branch = var.pages_production_branch
}

# Domaine custom du front (SPA Angular) sur le SOUS-DOMAINE DÉDIÉ same-origin
# `app_hostname` (DT-021/DT-024) : associe le hostname au projet Pages côté
# Cloudflare. Le ROUTAGE DNS est porté par `cloudflare_dns_record.app_pages`
# ci-dessous (nécessaire à cause du wildcard existant, cf. son commentaire).
# La route Worker `${app_hostname}/api/*` (worker.tf) se greffe sur la même
# origine → same-origin, pas de CORS.
# Gated par enable_custom_domains (domaine fourni par le bureau — escalade E-C/E-D).
resource "cloudflare_pages_domain" "web" {
  count = var.enable_custom_domains ? 1 : 0

  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.web.name
  name         = var.app_hostname

  # Durcissement (F-US018-2) : échoue au PLAN si le domaine custom est activé
  # sans sous-domaine dédié renseigné.
  lifecycle {
    precondition {
      condition     = var.app_hostname != ""
      error_message = "enable_custom_domains=true requiert `app_hostname` non vide (sous-domaine dédié same-origin, DT-024)."
    }
  }
}

# Enregistrement DNS SPÉCIFIQUE du sous-domaine dédié → projet Pages.
#
# Pourquoi un record explicite (le design DT-024 l'évitait) : la zone
# `totoshomelab.com` porte une entrée WILDCARD `*.totoshomelab.com` → Cloudflare
# Tunnel. Sans enregistrement PLUS SPÉCIFIQUE, `${app_hostname}/` serait capté
# par le wildcard et routé vers le Tunnel (→ 404, le front n'est pas servi). Un
# record spécifique l'emporte sur le wildcard → la racine est servie par Pages.
# La route Worker `${app_hostname}/api/*` reste prioritaire à l'edge pour l'API.
# `proxied = true` (orange cloud) : requis pour que Pages serve le custom domain
# et pour l'application de la route Worker. N'affecte NI le wildcard NI le Tunnel.
resource "cloudflare_dns_record" "app_pages" {
  count = var.enable_custom_domains ? 1 : 0

  zone_id = var.zone_id
  name    = var.app_hostname
  type    = "CNAME"
  content = "${cloudflare_pages_project.web.name}.pages.dev"
  proxied = true
  ttl     = 1 # 1 = automatique (obligatoire quand proxied)
}
