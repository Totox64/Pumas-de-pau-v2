# Variables Terraform — environnement dev. Sélection : -var-file=dev.tfvars.
# Secrets/ids sensibles fournis HORS dépôt (TF_VAR_*, backend-config).
environment             = "dev"
data_location           = "weur"
pages_production_branch = "main"
enable_custom_domains   = true
# zone_id fourni en CI via TF_VAR_zone_id (vars de dépôt TF_ZONE_ID).
app_hostname = "dev.pumasdepau.totoshomelab.com"
