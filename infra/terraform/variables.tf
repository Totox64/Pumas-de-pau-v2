# Variables d'entrée de l'IaC Cloudflare (SOCLE-T04).
#
# AUCUN secret n'est committé : les valeurs réelles sont fournies hors dépôt
# (terraform.tfvars local, non versionné, ou variables d'environnement
# TF_VAR_*). Voir terraform.tfvars.example et le README.

variable "cloudflare_account_id" {
  description = "Identifiant du compte Cloudflare cible (fourni par le bureau — escalade E4)."
  type        = string
}

variable "cloudflare_api_token" {
  description = "Token API Cloudflare (permissions Pages/Workers/D1/KV/R2/DNS). Secret — jamais committé (escalade E4)."
  type        = string
  sensitive   = true
}

variable "environment" {
  description = "Environnement de déploiement. `sandbox` est le seul environnement à ce stade (DT-008)."
  type        = string
  default     = "sandbox"

  validation {
    condition     = can(regex("^[a-z0-9]+$", var.environment))
    error_message = "environment doit être en minuscules/chiffres (ex. sandbox, prod)."
  }
}

variable "data_location" {
  description = "Hint de localisation des données (UE — DT-006). Appliqué à D1 (primary_location_hint) et R2 (location)."
  type        = string
  default     = "weur" # Western Europe (UE)

  validation {
    # Restreint aux régions de l'UE pour garantir la résidence des données (DT-006).
    condition     = contains(["weur", "eeur"], var.data_location)
    error_message = "data_location doit rester dans l'UE (weur ou eeur) — contrainte DT-006."
  }
}

variable "pages_production_branch" {
  description = "Branche de production du projet Pages (le CODE est déployé par wrangler/CI, pas par Terraform — DT-003). Doit rester alignée sur la branche par défaut du dépôt et sur le `--branch` utilisé par `wrangler pages deploy` en CD (DT-020 : `master`)."
  type        = string
  default     = "master"
}

# --- Domaine custom (escalade E4 : domaine fourni par le bureau) ------------
# Désactivé par défaut : le socle infra (D1/KV/R2/Pages/Worker) peut s'appliquer
# sans domaine confirmé. Activer une fois le domaine et la zone Cloudflare connus.

variable "enable_custom_domains" {
  description = "Active le rattachement des domaines custom (front Pages + API Worker). Requiert zone_id, web_hostname, api_hostname."
  type        = bool
  default     = false
}

variable "zone_id" {
  description = "Zone_id Cloudflare du domaine du club (DNS déjà géré chez Cloudflare — DT-002). Requis si enable_custom_domains = true."
  type        = string
  default     = ""
}

variable "web_hostname" {
  description = "Hostname public de la vitrine (front Pages), ex. www.exemple.fr. Requis si enable_custom_domains = true."
  type        = string
  default     = ""
}

variable "api_hostname" {
  description = "Hostname public de l'API (Worker Hono), ex. api.exemple.fr. Requis si enable_custom_domains = true."
  type        = string
  default     = ""
}
