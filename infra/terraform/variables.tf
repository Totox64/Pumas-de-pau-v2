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
  description = "Token API Cloudflare. Scopes granulaires requis (source de vérité : infra/terraform/README.md) : Account Cloudflare Pages/Workers Scripts/Workers KV Storage/D1/Workers R2 Storage: Edit + Zone DNS: Edit + Zone Workers Routes: Edit. Secret — jamais committé (escalade E4)."
  type        = string
  sensitive   = true
}

variable "environment" {
  description = "Environnement de déploiement (dev, staging, …). Fourni via -var-file=<env>.tfvars ; pas de défaut pour éviter tout apply implicite sur le mauvais env."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9]+$", var.environment))
    error_message = "environment doit être en minuscules/chiffres (ex. dev, staging)."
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
  description = "Branche de production du projet Pages (le CODE est déployé par wrangler/CI, pas par Terraform — DT-003). Doit rester alignée sur la branche par défaut du dépôt et sur le `--branch` utilisé par `wrangler pages deploy` en CD (DT-020 : `main`)."
  type        = string
  default     = "main"
}

# --- Domaine custom (escalade E4 : domaine fourni par le bureau) ------------
# Désactivé par défaut : le socle infra (D1/KV/R2/Pages/Worker) peut s'appliquer
# sans domaine confirmé. Activer une fois le domaine et la zone Cloudflare connus.

variable "enable_custom_domains" {
  description = "Active le rattachement same-origin : custom domain Pages sur app_hostname + route Worker `$${app_hostname}/api/*`. Requiert zone_id et app_hostname."
  type        = bool
  default     = false
}

variable "zone_id" {
  description = "Zone_id Cloudflare de la zone hébergeant app_hostname (DNS déjà géré chez Cloudflare — DT-002). Requis si enable_custom_domains = true."
  type        = string
  default     = ""
}

# Sous-domaine dédié SAME-ORIGIN (DT-021/DT-024). Une SEULE origine publique
# porte à la fois le front (Pages, `/*`) et l'API (route Worker, `/api/*`).
# Remplace l'ancien couple cross-origin web_hostname/api_hostname.
# CONTRAINTE DURE (DT-024) : app_hostname DOIT être distinct du FQDN servi par le
# Cloudflare Tunnel existant et du site existant, sous peine de collision DNS.
variable "app_hostname" {
  description = "Sous-domaine dédié same-origin portant le front (Pages) ET l'API (route /api/*). DOIT être distinct du FQDN du tunnel/site existant (DT-024). Fourni par <env>.tfvars ; `<env>.pumasdepau.totoshomelab.com`. Requis si enable_custom_domains = true."
  type        = string
}
