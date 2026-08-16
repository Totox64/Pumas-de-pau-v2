# Worker Hono unique (`pumas-api-sandbox`, DT-011) — empreinte Terraform.
#
# TENSION DT-003 / provider Cloudflare (décision à consolider) :
# Le provider ne permet pas de déclarer un Worker "vide" : la ressource
# `cloudflare_workers_script` EXIGE le contenu du script — or déployer le CODE
# du Worker via Terraform violerait DT-003. Le SCRIPT/SERVICE du Worker est donc
# possédé exclusivement par WRANGLER/CI (déploiement + bindings via wrangler.toml).
#
# L'empreinte du Worker dans Terraform se limite à son INFRASTRUCTURE DE ROUTAGE :
# le domaine custom qui attache le service `pumas-api-sandbox` à l'hostname public
# de l'API. Le nom du service apparaît ici (contrat `infra/naming.md`) sans que
# Terraform ne gère le code (DT-003 respecté).
#
# Rattachement gated par enable_custom_domains (domaine = escalade E4). Le
# service référencé doit exister (déployé par wrangler) AVANT l'apply de cette
# ressource — voir README §Ordre d'apply.
resource "cloudflare_workers_custom_domain" "api" {
  count = var.enable_custom_domains ? 1 : 0

  account_id = var.cloudflare_account_id
  hostname   = var.api_hostname
  service    = local.resource_names.worker_api
  zone_id    = var.zone_id
}
