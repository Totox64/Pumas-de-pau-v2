/**
 * Configuration d'environnement du build **déployé** (production — swap via
 * `fileReplacements` sur la configuration `production` du target `build`,
 * cf. `apps/web/project.json`).
 *
 * `apiBaseUrl: '/api'` (DT-021/DT-024) : le Worker API est servi **same-
 * origin**, sous `${app_hostname}/api/*` (Cloudflare Workers route) — le
 * front consomme donc l'API via des requêtes relatives à `/api`. Aucun CORS,
 * cookie de session `SameSite=Lax` conservé.
 */
export const environment = {
  production: true,
  apiBaseUrl: '/api',
};
