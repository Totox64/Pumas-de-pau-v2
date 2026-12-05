# Outputs: ids of the resources created by Terraform, to wire into
# `apps/api/wrangler.toml` (Worker bindings) and CI (DT-003).
# Terraform CREATES the resources -> wrangler REFERENCES them via these ids.

output "d1_database_id" {
  description = "database_id to copy into the D1 (DB) binding of wrangler.toml."
  value       = cloudflare_d1_database.main.id
}

output "d1_database_name" {
  description = "D1 database name (naming contract)."
  value       = cloudflare_d1_database.main.name
}

output "kv_sessions_namespace_id" {
  description = "Id of the KV sessions namespace (SESSIONS binding)."
  value       = cloudflare_workers_kv_namespace.sessions.id
}

output "kv_cache_namespace_id" {
  description = "Id of the KV cache namespace (CACHE binding)."
  value       = cloudflare_workers_kv_namespace.cache.id
}

output "r2_bucket_name" {
  description = "R2 bucket name (MEDIA binding)."
  value       = cloudflare_r2_bucket.media.name
}

output "pages_project_name" {
  description = "Name of the showcase Pages project (wrangler/CI deployment target)."
  value       = cloudflare_pages_project.web.name
}

output "pages_club_project_name" {
  description = "Name of the club space Pages project (wrangler/CI deployment target)."
  value       = cloudflare_pages_project.club.name
}

output "worker_service_name" {
  description = "Worker service name expected by wrangler (code deployment - DT-003)."
  value       = local.resource_names.worker_api
}

# --- Same-origin topology (DT-021/DT-024) -----------------------------------
# Outputs useful for verification (T03) and operational reporting. Null while
# enable_custom_domains = false (no domain/route provisioned).

output "site_url" {
  description = "Public same-origin URL of the showcase (front + API under /api/*), once domains are enabled."
  value       = var.enable_custom_domains ? "https://${var.site_hostname}" : null
}

output "club_url" {
  description = "Public same-origin URL of the club space (front + API under /api/*), once domains are enabled."
  value       = var.enable_custom_domains ? "https://${var.club_hostname}" : null
}

output "api_route_patterns" {
  description = "Patterns of the Worker routes intercepting the API on each host (`<host>/api/*`): showcase first, then club."
  value       = var.enable_custom_domains ? [cloudflare_workers_route.api_site[0].pattern, cloudflare_workers_route.api_club[0].pattern] : null
}

output "redirect_url" {
  description = "Host permanently redirected to the showcase (prod: www), once domains are enabled."
  value       = local.redirect_enabled ? "https://${var.redirect_hostname}" : null
}
