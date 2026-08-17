import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { hasCircle, type Circle } from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Garde de route paramétrée par le **cercle minimal requis** (US-001),
 * alignée 1:1 sur `requireCircle` côté API (`apps/api/src/middleware/auth.ts`,
 * même sémantique de rang — cf. DT-006 : le front ne fait **jamais foi**,
 * cette garde n'est qu'une UX de redirection, l'autorisation réelle reste
 * vérifiée par le serveur à chaque appel).
 *
 * `membre-joueur` est déjà le minimum "connecté" : `circleGuard('membre-joueur')`
 * couvre donc à la fois "route interne" et "route réservée à un rôle donné",
 * un seul mécanisme suffit (pas de garde `authGuard` séparée).
 *
 * Hydrate paresseusement la session via `ensureHydrated()` (idempotent) pour
 * couvrir un accès direct (deep-link) à une route protégée avant que
 * `main.ts` n'ait fini d'hydrater au bootstrap.
 *
 * Redirection :
 * - non connecté (`public`) → `/login` (critère US-001 « invité à se
 *   connecter »).
 * - connecté mais cercle insuffisant → `/access-denied` (critère US-001
 *   « coach-staff n'atteint pas les écrans bureau-admin »).
 */
export function circleGuard(minCircle: Circle): CanActivateFn {
  return (): Observable<boolean | UrlTree> => {
    const auth = inject(AuthService);
    const router = inject(Router);

    return auth.ensureHydrated().pipe(
      map(() => {
        if (hasCircle(auth.circle(), minCircle)) {
          return true;
        }
        return router.createUrlTree(
          auth.isAuthenticated() ? ['/access-denied'] : ['/login'],
        );
      }),
    );
  };
}
