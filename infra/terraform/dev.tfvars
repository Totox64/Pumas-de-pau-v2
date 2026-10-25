# Terraform variables - dev environment. Selection: -var-file=dev.tfvars.
# Secrets/sensitive ids are provided OUTSIDE the repo (TF_VAR_*, backend-config).
environment             = "dev"
data_location           = "weur"
pages_production_branch = "main"
# enable_custom_domains + zone_id are NOT in this file (a -var-file would
# override the TF_VAR_* knob, breaking the "domains off" bootstrap - DT-024).
# Driven outside the env: TF_VAR_enable_custom_domains / TF_VAR_zone_id; in CI,
# repo variables TF_ENABLE_CUSTOM_DOMAINS / TF_ZONE_ID.
site_hostname = "dev.pumasdepau.totoshomelab.com"
club_hostname = "dev.club.pumasdepau.totoshomelab.com"
