import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { AuthService } from './app/core/auth/auth.service';

bootstrapApplication(App, appConfig)
  .then((appRef) => {
    // Hydrate la session une fois, au vrai bootstrap (US-001) : hors DI de
    // test (jamais exécuté par les specs, cf. décision AuthService — pas
    // d'auto-hydratation dans le constructeur/APP_INITIALIZER pour ne pas
    // polluer les TestBed qui réutilisent `appConfig.providers`). Couvre le
    // cas nominal (chargement direct de l'app) ; `circleGuard` prend le
    // relais pour un deep-link direct vers une route protégée avant que
    // cette hydratation n'ait fini.
    appRef.injector.get(AuthService).ensureHydrated().subscribe();
  })
  .catch((err) => console.error(err));
