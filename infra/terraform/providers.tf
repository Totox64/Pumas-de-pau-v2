# Cloudflare provider configuration.
# The token comes from var.cloudflare_api_token (ephemeral secret, not committed).
provider "cloudflare" {
  api_token = var.cloudflare_api_token
}
