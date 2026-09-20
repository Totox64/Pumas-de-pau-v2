# Variables Terraform — environnement staging. Sélection : -var-file=staging.tfvars.
# Secrets/ids sensibles fournis HORS dépôt (TF_VAR_*, backend-config).
environment             = "staging"
data_location           = "weur"
pages_production_branch = "main"
# enable_custom_domains + zone_id NE sont PAS dans ce fichier (un -var-file
# écraserait le knob TF_VAR_*, cassant le bootstrap « domaines off » — DT-024).
# Pilotés hors env : TF_VAR_enable_custom_domains / TF_VAR_zone_id ; en CI, vars
# de dépôt TF_ENABLE_CUSTOM_DOMAINS / TF_ZONE_ID.
app_hostname = "staging.pumasdepau.totoshomelab.com"
