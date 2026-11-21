import { environment as devEnvironment } from './environment';
import { environment } from './environment.prod';

/**
 * Environment configuration of the **deployed** build (production, `ng build`
 * `production` configuration — swapped via `fileReplacements`, see
 * `apps/club/project.json`). DT-024 contract: the API Worker is served
 * same-origin under `/api/*` (Cloudflare Workers route), so the front end
 * must consume the API through `/api` (no CORS, see DT-021).
 */
describe('environment.prod', () => {
  it('déclare `production: true`', () => {
    expect(environment.production).toBe(true);
  });

  it("pointe l'API sous `/api` (same-origin, DT-024)", () => {
    expect(environment.apiBaseUrl).toBe('/api');
  });
});

describe('sandbox HelloAsso (DT-055, DT-063)', () => {
  it('refusée par le build déployé, acceptée par ng serve', () => {
    expect(environment.helloAssoSandbox).toBe(false);
    expect(devEnvironment.helloAssoSandbox).toBe(true);
  });
});
