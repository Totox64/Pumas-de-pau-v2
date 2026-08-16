# Sorties : identifiants des ressources créées par Terraform, à câbler dans
# `apps/api/wrangler.toml` (bindings du Worker) et la CI (DT-003).
# Terraform CRÉE les ressources → wrangler les RÉFÉRENCE via ces ids.

output "d1_database_id" {
  description = "database_id à reporter dans le binding D1 (DB) de wrangler.toml."
  value       = cloudflare_d1_database.main.id
}

output "d1_database_name" {
  description = "Nom de la base D1 (contrat de nommage)."
  value       = cloudflare_d1_database.main.name
}

output "kv_sessions_namespace_id" {
  description = "id du namespace KV sessions (binding SESSIONS)."
  value       = cloudflare_workers_kv_namespace.sessions.id
}

output "kv_cache_namespace_id" {
  description = "id du namespace KV cache (binding CACHE)."
  value       = cloudflare_workers_kv_namespace.cache.id
}

output "r2_bucket_name" {
  description = "Nom du bucket R2 (binding MEDIA)."
  value       = cloudflare_r2_bucket.media.name
}

output "pages_project_name" {
  description = "Nom du projet Pages (cible de déploiement wrangler/CI)."
  value       = cloudflare_pages_project.web.name
}

output "worker_service_name" {
  description = "Nom du service Worker attendu par wrangler (déploiement du code — DT-003)."
  value       = local.resource_names.worker_api
}
