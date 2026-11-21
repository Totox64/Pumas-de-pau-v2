/**
 * Default environment configuration (`ng serve`, `development` configuration,
 * and Vitest unit tests — which do NOT apply the `fileReplacements` of the
 * `build` configurations of `apps/club/project.json`).
 *
 * `apiBaseUrl: '/api'` (DT-029, fixes the auth 404 in dev — US-BUG-002):
 * aligned with prod (`environment.prod.ts`), the Worker already carrying
 * `basePath('/api')`. In dev, `/api/*` is **proxied** to `wrangler dev`
 * (`http://127.0.0.1:8787`, no path rewriting) via
 * `apps/club/proxy.conf.json`, wired on the `serve` target of
 * `apps/club/project.json` — this reproduces the prod same-origin topology
 * (DT-021/DT-024) on the Angular dev server side.
 *
 * `helloAssoSandbox: true`: locally the Worker may read the HelloAsso sandbox
 * (`HELLOASSO_API_BASE_URL`, DT-055), whose shop the Boutique page must then
 * frame (`HELLOASSO_SANDBOX` of `@pumas/helloasso-embed`, DT-063).
 */
export const environment = {
  production: false,
  apiBaseUrl: '/api',
  helloAssoSandbox: true,
};
