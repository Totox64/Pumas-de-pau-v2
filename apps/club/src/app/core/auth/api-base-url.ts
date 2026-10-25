import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * Base URL of the API consumed by `AuthService` (US001-FRONT).
 *
 * **Agreed same-origin topology (DT-021/DT-024, US018-T02)**: the API Worker
 * is served under `/api/*` on the same origin as the front end (Cloudflare
 * Workers route), no CORS. The value comes from `environment.apiBaseUrl`,
 * which is `'/api'` in every configuration:
 * - `environment.ts` (local dev / tests) → `'/api'` (DT-029, proxied to the
 *   local API);
 * - `environment.prod.ts` (**deployed** build, swapped by `fileReplacements`
 *   on the `production` configuration of `apps/club/project.json`) → `'/api'`.
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiBaseUrl,
});
