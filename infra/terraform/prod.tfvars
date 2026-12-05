# Terraform variables - prod environment. Selection: -var-file=prod.tfvars.
# Secrets/sensitive ids are provided OUTSIDE the repo (TF_VAR_*, backend-config).
environment             = "prod"
data_location           = "weur"
pages_production_branch = "main"
# enable_custom_domains + zone_id are NOT in this file (a -var-file would
# override the TF_VAR_* knob, breaking the "domains off" bootstrap - DT-024).
# Driven outside the file: TF_VAR_enable_custom_domains / TF_VAR_zone_id; in CI,
# variables TF_ENABLE_CUSTOM_DOMAINS / TF_ZONE_ID of the GitHub environment.
# Zone the token must read (zone guard, zone.tf).
zone_name     = "pumasdepau.com"
site_hostname = "pumasdepau.com"
club_hostname = "club.pumasdepau.com"
# Permanently redirected to https://pumasdepau.com (redirect.tf).
redirect_hostname = "www.pumasdepau.com"
