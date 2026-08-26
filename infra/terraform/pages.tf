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
# `app_hostname` (DT-021/DT-024). C'est CE domaine Pages qui crée l'enregistrement
# DNS du sous-domaine dédié ; la route Worker `${app_hostname}/api/*` (worker.tf)
# se greffe ensuite sur la même origine → same-origin, pas de CORS.
# Gated par enable_custom_domains (domaine fourni par le bureau — escalade E-C/E-D).
# DNS déjà géré chez Cloudflare (DT-002) → aucune migration DNS. Coût nul
# (free tier Pages, DT-002).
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
