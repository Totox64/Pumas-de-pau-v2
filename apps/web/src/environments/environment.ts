/**
 * Default environment configuration (`ng serve`, `development` configuration,
 * and Vitest unit tests — which do NOT apply the `fileReplacements` of the
 * `build` configurations of `apps/web/project.json`).
 *
 * Not consumed yet: the showcase shell makes no API call. Kept on purpose so
 * upcoming public content uses the same-origin `/api` (DT-021/DT-029) from
 * day one.
 *
 * In dev, `/api/*` is **proxied** to `wrangler dev` (`http://127.0.0.1:8787`,
 * no path rewriting: the Worker already carries `basePath('/api')`) via
 * `apps/web/proxy.conf.json`, wired on the `serve` target.
 */
export const environment = {
  production: false,
  apiBaseUrl: '/api',
};
