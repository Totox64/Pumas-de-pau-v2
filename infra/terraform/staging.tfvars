# Terraform variables - staging environment. Selection: -var-file=staging.tfvars.
# Secrets/sensitive ids are provided OUTSIDE the repo (TF_VAR_*, backend-config).
environment             = "staging"
data_location           = "weur"
pages_production_branch = "main"
# enable_custom_domains + zone_id are NOT in this file (a -var-file would
# override the TF_VAR_* knob, breaking the "domains off" bootstrap - DT-024).
# Driven outside the file: TF_VAR_enable_custom_domains / TF_VAR_zone_id; in CI,
# variables TF_ENABLE_CUSTOM_DOMAINS / TF_ZONE_ID of the GitHub environment.
# Zone the token must read (zone guard, zone.tf).
zone_name     = "totoshomelab.com"
site_hostname = "staging.pumasdepau.totoshomelab.com"
club_hostname = "staging.club.pumasdepau.totoshomelab.com"
