import { environment } from './environment.prod';

/**
 * Configuration d'environnement du build **déployé** (production, `ng build`
 * configuration `production` — swap via `fileReplacements`, cf.
 * `apps/web/project.json`). Contrat DT-024 : le Worker API est servi
 * same-origin sous `/api/*` (Cloudflare Workers route), le front doit donc
 * consommer l'API via `/api` (aucun CORS, cf. DT-021).
 */
describe('environment.prod', () => {
  it('déclare `production: true`', () => {
    expect(environment.production).toBe(true);
  });

  it("pointe l'API sous `/api` (same-origin, DT-024)", () => {
    expect(environment.apiBaseUrl).toBe('/api');
  });
});
