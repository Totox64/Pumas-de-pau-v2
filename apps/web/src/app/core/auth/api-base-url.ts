import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

/**
 * URL de base de l'API consommée par `AuthService` (US001-FRONT).
 *
 * **Topologie same-origin actée (DT-021/DT-024, US018-T02)** : le Worker API
 * est servi sous `/api/*` de la même origine que le front (Cloudflare
 * Workers route), aucun CORS. La valeur vient de `environment.apiBaseUrl` :
 * - `environment.ts` (dev local / tests) → `''` (requêtes relatives à
 *   l'origine du front, comportement historique inchangé) ;
 * - `environment.prod.ts` (build **déployé**, swap par `fileReplacements`
 *   sur la configuration `production` de `apps/web/project.json`) → `/api`.
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiBaseUrl,
});
