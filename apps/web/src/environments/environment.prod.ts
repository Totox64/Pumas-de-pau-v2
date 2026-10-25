/**
 * Environment configuration of the **deployed** build (production — swapped
 * via `fileReplacements` on the `production` configuration of the `build`
 * target, see `apps/web/project.json`).
 *
 * `apiBaseUrl: '/api'` (DT-021/DT-024): the API Worker is served
 * **same-origin**, under `<host>/api/*` (Cloudflare Workers route, DT-024) —
 * the front end therefore consumes the API through requests relative to
 * `/api`. No CORS, `SameSite=Lax` session cookie preserved. Not consumed yet
 * by the showcase shell (see `environment.ts`).
 */
export const environment = {
  production: true,
  apiBaseUrl: '/api',
};
