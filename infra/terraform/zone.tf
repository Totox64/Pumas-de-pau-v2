# Zone guard: refuses any plan whose credentials do not reach the expected
# zone, in every environment and even with custom domains off.
#
# GitHub falls back on a repository secret or variable when the environment
# lacks one, and the pipeline cannot tell where a value comes from. Each
# <env>.tfvars therefore names the zone it expects (`zone_name`): the plan fails
# here when the token cannot read the zone designated by TF_ZONE_ID (wrong
# account), when its name differs (wrong TF_ZONE_ID), or when it belongs to
# another account than `cloudflare_account_id`. Data sources are read at plan
# time, so nothing is created. Required token permission: Zone > Zone: Read.
data "cloudflare_zone" "target" {
  zone_id = var.zone_id

  lifecycle {
    postcondition {
      condition     = self.name == var.zone_name
      error_message = "The token reads zone `${self.name}`, expected `${var.zone_name}`: wrong account or wrong TF_ZONE_ID. Nothing is created."
    }
    postcondition {
      condition     = self.account.id == var.cloudflare_account_id
      error_message = "Zone `${self.name}` belongs to another account than cloudflare_account_id. Nothing is created."
    }
  }
}
