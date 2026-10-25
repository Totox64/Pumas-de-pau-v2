# Input variables of the Cloudflare IaC (SOCLE-T04).
#
# NO secret is committed: real values are supplied outside the repository
# (local terraform.tfvars, not versioned, or TF_VAR_* environment variables).
# See terraform.tfvars.example and the README.

variable "cloudflare_account_id" {
  description = "Target Cloudflare account id (supplied by the club board — escalation E4)."
  type        = string
}

# Ephemeral (Terraform >= 1.10): the value is not written to the saved plan
# (the tfplan artifact archived by CI), unlike a merely sensitive variable; it
# must be supplied again at `apply` time (DT-025). Only usable in ephemeral
# contexts such as the provider block: Terraform rejects it in a resource
# argument or a root output.
variable "cloudflare_api_token" {
  description = "Cloudflare API token. Required granular scopes (source of truth: infra/terraform/README.md): Account Cloudflare Pages/Workers Scripts/Workers KV Storage/D1/Workers R2 Storage: Edit + Zone DNS: Edit + Zone Workers Routes: Edit. Secret — never committed (escalation E4)."
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "environment" {
  description = "Deployment environment (dev, staging, …). Supplied via -var-file=<env>.tfvars; no default, to avoid any implicit apply on the wrong env."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9]+$", var.environment))
    error_message = "environment must be lowercase letters/digits (e.g. dev, staging)."
  }
}

variable "data_location" {
  description = "Data location hint (EU — DT-006). Applied to D1 (primary_location_hint) and R2 (location)."
  type        = string
  default     = "weur" # Western Europe (EU)

  validation {
    # Restricted to EU regions to guarantee data residency (DT-006).
    condition     = contains(["weur", "eeur"], var.data_location)
    error_message = "data_location must stay in the EU (weur or eeur) — DT-006 constraint."
  }
}

variable "pages_production_branch" {
  description = "Production branch of the Pages project (the CODE is deployed by wrangler/CI, not by Terraform — DT-003). Must stay aligned with the repository default branch and with the `--branch` used by `wrangler pages deploy` in CD (DT-020: `main`)."
  type        = string
  default     = "main"
}

# --- Custom domain (escalation E4: domain supplied by the club board) -------
# Disabled by default: the infra base (D1/KV/R2/Pages/Worker) can be applied
# without a confirmed domain. Enable once the domain and Cloudflare zone are known.

variable "enable_custom_domains" {
  description = "Enables the same-origin wiring: Pages custom domain on app_hostname + Worker route `$${app_hostname}/api/*`. Requires zone_id and app_hostname."
  type        = bool
  default     = false
}

variable "zone_id" {
  description = "Cloudflare zone_id of the zone hosting app_hostname (DNS already managed by Cloudflare — DT-002). Required if enable_custom_domains = true."
  type        = string
  default     = ""
}

# Dedicated SAME-ORIGIN subdomain (DT-021/DT-024). A SINGLE public origin
# serves both the front end (Pages, `/*`) and the API (Worker route, `/api/*`).
# Replaces the former cross-origin web_hostname/api_hostname pair.
# HARD CONSTRAINT (DT-024): app_hostname MUST differ from the FQDN served by the
# existing Cloudflare Tunnel and from the existing site, or DNS will collide.
variable "app_hostname" {
  description = "Dedicated same-origin subdomain serving the front end (Pages) AND the API (route /api/*). MUST differ from the FQDN of the existing tunnel/site (DT-024). Supplied by <env>.tfvars; `<env>.pumasdepau.totoshomelab.com`. Required if enable_custom_domains = true."
  type        = string
}
