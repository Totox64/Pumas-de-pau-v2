/**
 * Default environment configuration (`ng serve`, `development` configuration,
 * and Vitest unit tests — which do NOT apply the `fileReplacements` of the
 * `build` configurations of `apps/web/project.json`).
 *
 * `apiBaseUrl` is not consumed: public content reaches the same-origin `/api`
 * (DT-021/DT-029) through `API_BASE_URL` (`app/core/api/api-base-url.ts`).
 *
 * In dev, `/api/*` is **proxied** to `wrangler dev` (`http://127.0.0.1:8787`,
 * no path rewriting: the Worker already carries `basePath('/api')`) via
 * `apps/web/proxy.conf.json`, wired on the `serve` target.
 *
 * `helloAssoSandbox: true`: locally the Worker may read the HelloAsso sandbox
 * (`HELLOASSO_API_BASE_URL`, DT-055), whose forms the pages must then frame
 * (`HELLOASSO_SANDBOX` of `@pumas/helloasso-embed`, DT-063).
 */
export const environment = {
  production: false,
  apiBaseUrl: '/api',
  helloAssoSandbox: true,
};
