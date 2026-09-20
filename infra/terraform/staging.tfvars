# Variables Terraform — environnement staging. Sélection : -var-file=staging.tfvars.
# Secrets/ids sensibles fournis HORS dépôt (TF_VAR_*, backend-config).
environment             = "staging"
data_location           = "weur"
pages_production_branch = "main"
enable_custom_domains   = true
# zone_id fourni en CI via TF_VAR_zone_id (vars de dépôt TF_ZONE_ID).
app_hostname = "staging.pumasdepau.totoshomelab.com"
