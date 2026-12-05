# Input variables of the Cloudflare IaC (SOCLE-T04).
#
# NO secret is committed: real values are provided outside the repo (local,
# unversioned terraform.tfvars, or TF_VAR_* environment variables). See
# terraform.tfvars.example and the README.

variable "cloudflare_account_id" {
  description = "Target Cloudflare account id (provided by the club office - escalation E4)."
  type        = string
}

# Ephemeral (Terraform >= 1.10): the value is not written to a saved plan file,
# unlike a merely sensitive variable; it must be supplied again at `apply` time
# (DT-025). Only usable in ephemeral contexts such as the provider block:
# Terraform rejects it in a resource argument or a root output.
variable "cloudflare_api_token" {
  description = "Cloudflare API token. Required granular scopes (source of truth: infra/terraform/README.md): Account Cloudflare Pages/Workers Scripts/Workers KV Storage/D1/Workers R2 Storage: Edit + Zone DNS: Edit + Zone Workers Routes: Edit + Zone Zone: Read (zone guard) + Zone Single Redirect: Edit (www redirect, prod token only). Secret - never committed (escalation E4)."
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "environment" {
  description = "Deployment environment (dev, staging, prod). Provided via -var-file=<env>.tfvars; no default to avoid any implicit apply on the wrong env."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9]+$", var.environment))
    error_message = "environment must be lowercase letters/digits (e.g. dev, staging, prod)."
  }
}

variable "data_location" {
  description = "Data location hint (EU - DT-006). Applied to D1 (primary_location_hint) and R2 (location)."
  type        = string
  default     = "weur" # Western Europe (EU)

  validation {
    # Restricted to EU regions to guarantee data residency (DT-006).
    condition     = contains(["weur", "eeur"], var.data_location)
    error_message = "data_location must stay within the EU (weur or eeur) - DT-006 constraint."
  }
}

variable "pages_production_branch" {
  description = "Production branch of the Pages projects (the CODE is deployed by wrangler/CI, not by Terraform - DT-003). Must stay aligned with the repo default branch and the `--branch` used by `wrangler pages deploy` in CD (DT-020: `main`)."
  type        = string
  default     = "main"
}

# --- Custom domains (escalation E4: domain provided by the club office) -----
# Disabled by default: the infra foundation (D1/KV/R2/Pages/Worker) can be
# applied without a confirmed domain. Enable once the domain and the Cloudflare
# zone are known.

variable "enable_custom_domains" {
  description = "Enables same-origin attachment for both hosts: Pages custom domains on site_hostname and club_hostname + Worker routes `$${site_hostname}/api/*` and `$${club_hostname}/api/*`. Requires zone_id, site_hostname and club_hostname."
  type        = bool
  default     = false
}

variable "zone_id" {
  description = "Cloudflare zone_id of the zone hosting the environment's hostnames (TF_ZONE_ID variable of the GitHub environment in CI). Required in every environment: the zone guard (zone.tf) reads it, custom domains off included."
  type        = string

  validation {
    condition     = length(trimspace(var.zone_id)) > 0
    error_message = "zone_id is required in every environment: the zone guard reads it (TF_ZONE_ID variable of the GitHub environment)."
  }
}

variable "zone_name" {
  description = "Name of the zone the environment expects (zone guard, zone.tf): `totoshomelab.com` for dev and staging, `pumasdepau.com` for prod. Provided by <env>.tfvars."
  type        = string
}

# Two SAME-ORIGIN hosts per environment (DT-021/DT-024). Each host serves its
# own Pages project (`/*`) and the API (Worker route, `/api/*`).
# HARD CONSTRAINT (DT-024): both hostnames MUST be distinct from the FQDN served
# by the existing Cloudflare Tunnel and from the existing site, otherwise DNS
# collision.
variable "site_hostname" {
  description = "Showcase host: Pages `pumas-web-<env>` on `/*`, Worker on `/api/*`. MUST be distinct from the existing tunnel/site FQDN (DT-024). Provided by <env>.tfvars (`<env>.pumasdepau.totoshomelab.com`, prod: `pumasdepau.com`). Required if enable_custom_domains = true."
  type        = string
}

variable "club_hostname" {
  description = "Club space host: Pages `pumas-club-<env>` on `/*`, Worker on `/api/*`. MUST be distinct from the existing tunnel/site FQDN (DT-024) and MUST equal site_hostname with `club` inserted before the `pumasdepau` label (showcase clubUrlFor rule, DT-021; checked by a precondition). Provided by <env>.tfvars (`<env>.club.pumasdepau.totoshomelab.com`, prod: `club.pumasdepau.com`). Required if enable_custom_domains = true."
  type        = string
}

variable "redirect_hostname" {
  description = "Optional host permanently redirected (301) to https://<site_hostname>, path and query string kept (redirect.tf). Set only in prod.tfvars (`www.pumasdepau.com`); empty elsewhere. Gated by enable_custom_domains."
  type        = string
  default     = ""
}
