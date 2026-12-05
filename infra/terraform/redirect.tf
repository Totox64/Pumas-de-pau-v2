# Optional redirect host (prod: www.pumasdepau.com), permanently redirected to
# https://<site_hostname> with path and query string kept. Set only in
# prod.tfvars; gated by enable_custom_domains like every other host.
#
# DNS: a proxied AAAA record on the discard address `100::`. The Cloudflare
# proxy answers and the redirect rule fires before any origin is contacted;
# the address itself is never reached.
# Rule: a zone ruleset of the `http_request_dynamic_redirect` phase (Single
# Redirects, free plan). Only one such ruleset exists per zone: this is it.
# Required token permission: Zone > Single Redirect: Edit.
locals {
  redirect_enabled = var.enable_custom_domains && var.redirect_hostname != ""
}

resource "cloudflare_dns_record" "redirect" {
  count = local.redirect_enabled ? 1 : 0

  zone_id = var.zone_id
  name    = var.redirect_hostname
  type    = "AAAA"
  content = "100::"
  proxied = true
  ttl     = 1 # 1 = automatic (mandatory when proxied)
}

resource "cloudflare_ruleset" "redirect" {
  count = local.redirect_enabled ? 1 : 0

  zone_id = var.zone_id
  name    = "pumas-redirect-${var.environment}"
  kind    = "zone"
  phase   = "http_request_dynamic_redirect"

  rules = [
    {
      ref         = "redirect_to_site"
      description = "${var.redirect_hostname} -> https://${var.site_hostname}"
      expression  = "(http.host eq \"${var.redirect_hostname}\")"
      action      = "redirect"
      action_parameters = {
        from_value = {
          status_code           = 301
          preserve_query_string = true
          target_url = {
            expression = "concat(\"https://${var.site_hostname}\", http.request.uri.path)"
          }
        }
      }
    }
  ]
}
