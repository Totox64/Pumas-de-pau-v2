# Offline plan tests of the staging environment (simulated provider):
#   terraform init -backend=false
#   terraform test -var-file=staging.tfvars -filter=tests/staging.tftest.hcl

mock_provider "cloudflare" {}

variables {
  cloudflare_api_token  = "test-token"
  cloudflare_account_id = "acct-expected"
  zone_id               = "0123456789abcdef0123456789abcdef"
}

override_data {
  target = data.cloudflare_zone.target
  values = {
    name    = "totoshomelab.com"
    account = { id = "acct-expected" }
  }
}

override_resource {
  target = cloudflare_pages_project.web
  values = { subdomain = "pumas-web-staging.pages.dev" }
}

override_resource {
  target = cloudflare_pages_project.club
  values = { subdomain = "pumas-club-staging.pages.dev" }
}

run "zone_matches_domains_on" {
  command = apply

  variables {
    enable_custom_domains = true
  }

  assert {
    condition     = cloudflare_dns_record.site_pages[0].name == "staging.pumasdepau.totoshomelab.com"
    error_message = "Showcase record on the staging host."
  }

  assert {
    condition     = cloudflare_dns_record.club_pages[0].name == "staging.club.pumasdepau.totoshomelab.com"
    error_message = "Club record on the staging club host."
  }

  assert {
    condition     = cloudflare_dns_record.site_pages[0].content == "pumas-web-staging.pages.dev"
    error_message = "Showcase record targets the project's pages.dev subdomain."
  }

  assert {
    condition     = length(cloudflare_dns_record.redirect) == 0 && length(cloudflare_ruleset.redirect) == 0
    error_message = "No redirect host outside prod."
  }
}

run "zone_name_mismatch" {
  command = plan

  override_data {
    target = data.cloudflare_zone.target
    values = {
      name    = "pumasdepau.com"
      account = { id = "acct-expected" }
    }
  }

  expect_failures = [data.cloudflare_zone.target]
}
