/**
 * Environment configuration of the **deployed** build (production — swapped
 * via `fileReplacements` on the `production` configuration of the `build`
 * target, see `apps/club/project.json`).
 *
 * `apiBaseUrl: '/api'` (DT-021/DT-024): the API Worker is served
 * **same-origin**, under `${app_hostname}/api/*` (Cloudflare Workers route) —
 * the front end therefore consumes the API through requests relative to
 * `/api`. No CORS, `SameSite=Lax` session cookie preserved.
 */
export const environment = {
  production: true,
  apiBaseUrl: '/api',
};
