import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TitleStrategy, provideRouter } from '@angular/router';
import { appRoutes } from './app.routes';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    // Titre de page (barre compacte + onglet). `useExisting` : le routeur et
    // le shell partagent la même instance `providedIn: 'root'`.
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    // Backend XHR par défaut (pas `withFetch()`) : le service worker (PWA,
    // DT-009) intercepte les requêtes réseau au niveau du navigateur via
    // l'événement `fetch`, quel que soit le mécanisme utilisé côté
    // `HttpClient` — pas de gain fonctionnel à `withFetch()` ici, alors que
    // son bundle fetch backend a un coût (budget serré, cf. décision au
    // fichier d'avancement US001-FRONT).
    provideHttpClient(),
    provideAnimationsAsync(),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
