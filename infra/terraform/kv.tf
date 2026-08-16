# Namespaces KV — sessions (cookie signé + KV, DT-005) et cache/config (DT-004).
# Deux namespaces distincts pour cloisonner les cycles de vie.

resource "cloudflare_workers_kv_namespace" "sessions" {
  account_id = var.cloudflare_account_id
  title      = local.resource_names.kv_sessions
}

resource "cloudflare_workers_kv_namespace" "cache" {
  account_id = var.cloudflare_account_id
  title      = local.resource_names.kv_cache
}
