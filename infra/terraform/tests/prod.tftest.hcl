# Offline plan tests of the prod environment, with a simulated Cloudflare
# provider: nothing is created, no credential is needed.
#   terraform init -backend=false
#   terraform test -var-file=prod.tfvars -filter=tests/prod.tftest.hcl
# Hosts and zone name come from prod.tfvars. Runs that assert values use
# `command = apply` (Terraform 1.10 only knows simulated computed values at
# apply); runs expecting a guard failure use `command = plan`, where it fires.

mock_provider "cloudflare" {}

variables {
  cloudflare_api_token  = "test-token"
  cloudflare_account_id = "acct-expected"
  zone_id               = "0123456789abcdef0123456789abcdef"
}

override_data {
  target = data.cloudflare_zone.target
  values = {
    name    = "pumasdepau.com"
    account = { id = "acct-expected" }
  }
}

# A new account may get a suffixed pages.dev subdomain when the name is taken.
override_resource {
  target = cloudflare_pages_project.web
  values = { subdomain = "pumas-web-prod-x1y.pages.dev" }
}

override_resource {
  target = cloudflare_pages_project.club
  values = { subdomain = "pumas-club-prod-x1y.pages.dev" }
}

run "zone_matches_domains_off" {
  command = apply

  variables {
    enable_custom_domains = false
  }

  assert {
    condition     = length(cloudflare_dns_record.site_pages) == 0 && length(cloudflare_workers_route.api_site) == 0
    error_message = "Domains off: no DNS record and no Worker route."
  }

  assert {
    condition     = length(cloudflare_dns_record.redirect) == 0 && length(cloudflare_ruleset.redirect) == 0
    error_message = "Domains off: no www record and no redirect rule."
  }
}

run "zone_name_mismatch" {
  command = plan

  override_data {
    target = data.cloudflare_zone.target
    values = {
      name    = "totoshomelab.com"
      account = { id = "acct-expected" }
    }
  }

  expect_failures = [data.cloudflare_zone.target]
}

run "zone_account_mismatch" {
  command = plan

  override_data {
    target = data.cloudflare_zone.target
    values = {
      name    = "pumasdepau.com"
      account = { id = "acct-dev" }
    }
  }

  expect_failures = [data.cloudflare_zone.target]
}

run "zone_id_empty" {
  command = plan

  variables {
    zone_id = ""
  }

  expect_failures = [var.zone_id]
}

run "domains_on_targets_real_pages_subdomain" {
  command = apply

  variables {
    enable_custom_domains = true
  }

  assert {
    condition     = cloudflare_dns_record.site_pages[0].name == "pumasdepau.com"
    error_message = "Showcase record on the apex."
  }

  assert {
    condition     = cloudflare_dns_record.site_pages[0].content == "pumas-web-prod-x1y.pages.dev"
    error_message = "Showcase record targets the real pages.dev subdomain."
  }

  assert {
    condition     = cloudflare_dns_record.club_pages[0].content == "pumas-club-prod-x1y.pages.dev"
    error_message = "Club record targets the real pages.dev subdomain."
  }

  assert {
    condition     = cloudflare_workers_route.api_club[0].pattern == "club.pumasdepau.com/api/*"
    error_message = "API route on the club host."
  }

  assert {
    condition     = cloudflare_d1_database.main.name == "pumas-db-prod"
    error_message = "Prod database name."
  }
}

run "www_redirect_when_domains_on" {
  command = apply

  variables {
    enable_custom_domains = true
  }

  assert {
    condition     = cloudflare_dns_record.redirect[0].name == "www.pumasdepau.com"
    error_message = "www record name."
  }

  assert {
    condition     = cloudflare_dns_record.redirect[0].type == "AAAA" && cloudflare_dns_record.redirect[0].content == "100::"
    error_message = "www record: AAAA 100:: (the proxy answers, no origin)."
  }

  assert {
    condition     = cloudflare_dns_record.redirect[0].proxied == true
    error_message = "www record proxied, so the redirect rule applies."
  }

  assert {
    condition     = cloudflare_ruleset.redirect[0].phase == "http_request_dynamic_redirect" && cloudflare_ruleset.redirect[0].kind == "zone"
    error_message = "Zone redirect ruleset."
  }

  assert {
    condition     = cloudflare_ruleset.redirect[0].rules[0].expression == "(http.host eq \"www.pumasdepau.com\")"
    error_message = "Rule matches the www host only."
  }

  assert {
    condition     = cloudflare_ruleset.redirect[0].rules[0].action_parameters.from_value.status_code == 301
    error_message = "Permanent redirect."
  }

  assert {
    condition     = cloudflare_ruleset.redirect[0].rules[0].action_parameters.from_value.preserve_query_string == true
    error_message = "Query string kept."
  }

  assert {
    condition     = cloudflare_ruleset.redirect[0].rules[0].action_parameters.from_value.target_url.expression == "concat(\"https://pumasdepau.com\", http.request.uri.path)"
    error_message = "Target: https://pumasdepau.com, path kept."
  }
}
