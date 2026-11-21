/**
 * Environment configuration of the **deployed** build (production — swapped
 * via `fileReplacements` on the `production` configuration of the `build`
 * target, see `apps/club/project.json`).
 *
 * `apiBaseUrl: '/api'` (DT-021/DT-024): the API Worker is served
 * **same-origin**, under `<host>/api/*` (Cloudflare Workers route, DT-024) —
 * the front end therefore consumes the API through requests relative to
 * `/api`. No CORS, `SameSite=Lax` session cookie preserved.
 *
 * `helloAssoSandbox: false`: deployed environments read the production
 * HelloAsso API (`HELLOASSO_API_BASE_URL` of the `[env.*.vars]` in
 * `apps/api/wrangler.toml`), so the Boutique page only frames production
 * HelloAsso hosts (`HELLOASSO_SANDBOX` of `@pumas/helloasso-embed`, DT-055,
 * DT-063).
 */
export const environment = {
  production: true,
  apiBaseUrl: '/api',
  helloAssoSandbox: false,
};
