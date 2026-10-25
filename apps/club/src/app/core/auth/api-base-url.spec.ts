import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { API_BASE_URL } from './api-base-url';

/**
 * Le token `API_BASE_URL` doit refléter `environment.apiBaseUrl` (US018-T02,
 * DT-024), pas une valeur figée en dur.
 *
 * NB isolation : les fichiers de test du projet `web` partagent le même
 * registre de modules (pas d'isolation inter-fichiers). On évite donc
 * `vi.mock` + `vi.resetModules`, qui soit ne s'appliquaient pas de façon
 * déterministe (mock non pris selon l'ordre des fichiers), soit polluaient les
 * autres specs (reset global du registre). On assert directement que le token
 * renvoie la valeur courante de `environment.apiBaseUrl`. La bascule du build
 * déployé vers `/api` (via `environment.prod.ts` + `fileReplacements`) est
 * couverte, elle, par `environment.prod.spec.ts`.
 */
describe('API_BASE_URL', () => {
  it('reflète `environment.apiBaseUrl` (valeur non figée en dur)', () => {
    expect(TestBed.inject(API_BASE_URL)).toBe(environment.apiBaseUrl);
  });
});
