/**
 * Configuration d'environnement par défaut (`ng serve`, configuration
 * `development`, et tests unitaires Vitest — qui n'appliquent PAS les
 * `fileReplacements` des configurations `build` de `apps/web/project.json`).
 *
 * `apiBaseUrl` vide : les requêtes HTTP restent **relatives** à l'origine du
 * front, comportement historique du dev local léger (`ng serve` seul, sans
 * Worker API local). Le build **déployé** (configuration `production`)
 * bascule sur `environment.prod.ts` via `fileReplacements`, qui pointe l'API
 * sous `/api` (topologie same-origin, DT-021/DT-024).
 */
export const environment = {
  production: false,
  apiBaseUrl: '',
};
