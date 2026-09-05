/**
 * Configuration d'environnement par défaut (`ng serve`, configuration
 * `development`, et tests unitaires Vitest — qui n'appliquent PAS les
 * `fileReplacements` des configurations `build` de `apps/web/project.json`).
 *
 * `apiBaseUrl: '/api'` (DT-029, corrige le 404 auth en dev — US-BUG-002) :
 * aligné sur la prod (`environment.prod.ts`), le Worker portant déjà
 * `basePath('/api')`. En dev, `/api/*` est **proxifié** vers `wrangler dev`
 * (`http://127.0.0.1:8787`, sans réécriture de chemin) via
 * `apps/web/proxy.conf.json`, câblé sur le target `serve` de
 * `apps/web/project.json` — cela reproduit la topologie same-origin de la
 * prod (DT-021/DT-024) côté dev-server Angular.
 */
export const environment = {
  production: false,
  apiBaseUrl: '/api',
};
