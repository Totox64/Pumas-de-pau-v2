# Configuration du provider Cloudflare.
# Le token est fourni via var.cloudflare_api_token (secret, non committé).
provider "cloudflare" {
  api_token = var.cloudflare_api_token
}
