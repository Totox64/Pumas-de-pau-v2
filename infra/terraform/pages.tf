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

# Domaine custom du front (vitrine). Gated par enable_custom_domains
# (domaine fourni par le bureau — escalade E4). DNS déjà géré chez Cloudflare
# (DT-002) → aucune migration DNS. Coût nul (free tier Pages, DT-002).
resource "cloudflare_pages_domain" "web" {
  count = var.enable_custom_domains ? 1 : 0

  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.web.name
  name         = var.web_hostname
}
