# Worker Hono unique (`pumas-api-sandbox`, DT-011) — empreinte Terraform.
#
# TENSION DT-003 / provider Cloudflare (actée DT-018, réalignée DT-024) :
# Le provider ne permet pas de déclarer un Worker "vide" : la ressource
# `cloudflare_workers_script` EXIGE le contenu du script — or déployer le CODE
# du Worker via Terraform violerait DT-003. Le SCRIPT/SERVICE du Worker est donc
# possédé exclusivement par WRANGLER/CI (déploiement + bindings via wrangler.toml).
#
# TOPOLOGIE SAME-ORIGIN (DT-021/DT-024) : le front (Pages) porte le sous-domaine
# dédié `app_hostname` (cf. pages.tf) et l'API est montée en ROUTE de chemin sous
# cette MÊME origine — `${app_hostname}/api/*` — via `cloudflare_workers_route`,
# et NON plus via un domaine custom séparé (`cloudflare_workers_custom_domain`,
# modèle cross-origin abandonné). Ainsi `API_BASE_URL='/api'` reste relatif, le
# cookie de session reste `SameSite=Lax` et il n'y a AUCUN CORS (DT-021).
#
# L'empreinte du Worker dans Terraform se limite donc à son INFRASTRUCTURE DE
# ROUTAGE : la route qui attache le service `pumas-api-sandbox` au chemin
# `/api/*` du sous-domaine dédié. Le nom du service apparaît ici (contrat
# `infra/naming.md`) sans que Terraform ne gère le code (DT-003 respecté).
#
# AUCUN `cloudflare_record` autonome n'est déclaré : le custom domain Pages
# (pages.tf) crée l'enregistrement DNS du sous-domaine dédié, et la route se
# greffe sur cette origine. Déclarer un record explicite serait inutile et
# augmenterait la surface de collision DNS avec le tunnel/site existants (DT-024).
#
# Rattachement gated par enable_custom_domains (domaine = escalade E-C/E-D). Le
# service référencé doit exister (déployé par wrangler) AVANT l'apply de cette
# ressource — voir README §Ordre d'apply.
resource "cloudflare_workers_route" "api" {
  count = var.enable_custom_domains ? 1 : 0

  zone_id = var.zone_id
  pattern = "${var.app_hostname}/api/*"
  script  = local.resource_names.worker_api

  # Durcissement (F-US018-2) : échoue au PLAN, pas à l'APPLY, si le rattachement
  # same-origin est activé sans ses entrées obligatoires.
  lifecycle {
    precondition {
      condition     = var.zone_id != "" && var.app_hostname != ""
      error_message = "enable_custom_domains=true requiert `zone_id` ET `app_hostname` non vides (route ${var.app_hostname}/api/*, DT-024)."
    }
  }
}
