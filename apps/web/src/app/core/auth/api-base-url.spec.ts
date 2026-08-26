import { TestBed } from '@angular/core/testing';

/**
 * Le token `API_BASE_URL` doit refléter `environment.apiBaseUrl` (US018-T02,
 * DT-024), pas une valeur figée en dur : en dev/test (`environment.ts`, non
 * remplacé par `fileReplacements`), la valeur reste vide — dev local
 * inchangé. Le build déployé bascule sur `environment.prod.ts` (`/api`),
 * couvert par `environment.prod.spec.ts`.
 *
 * `vi.mock` isole ce test de la vraie valeur de `environment.ts` : on
 * prouve que le token **lit** `environment.apiBaseUrl` plutôt que de coder
 * une valeur en dur dans `api-base-url.ts`.
 */
vi.mock('../../../environments/environment', () => ({
  environment: { production: false, apiBaseUrl: '/sentinel-from-environment' },
}));

describe('API_BASE_URL', () => {
  it('lit `environment.apiBaseUrl` (pas une valeur en dur)', async () => {
    const { API_BASE_URL } = await import('./api-base-url');

    const baseUrl = TestBed.inject(API_BASE_URL);

    expect(baseUrl).toBe('/sentinel-from-environment');
  });
});
