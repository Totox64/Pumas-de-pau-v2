import { InjectionToken } from '@angular/core';

/**
 * URL de base de l'API consommée par `AuthService` (US001-FRONT).
 *
 * Par défaut `''` (chaîne vide) : les requêtes HTTP sont **relatives** à
 * l'origine du front (`fetch('/auth/login')` par ex.), ce qui fonctionne tant
 * que front et back sont servis sous le même domaine.
 *
 * **Décision à consolider par le TechLead** : la topologie réelle (front sur
 * Cloudflare Pages, back sur un Worker à domaine séparé — cf. notes
 * US001-BACK sur `SameSite=Lax` cross-domain) n'est pas encore tranchée à ce
 * stade du socle. Ce token permet de surcharger l'URL via un provider dédié
 * (ex. à la tâche d'environnement/déploiement T05) sans toucher au code
 * appelant, une fois la topologie actée.
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => '',
});
