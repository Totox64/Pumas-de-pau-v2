import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Garde « connecté » (aucun rôle requis — l'auto-inscription crée des
 * comptes sans rôle, DT-005), alignée sur `requireAuth` côté API. UX de
 * redirection uniquement (DT-006) : non connecté →
 * `/login?retour=<URL demandée>` (sans `retour` pour `/`, déjà la valeur par
 * défaut).
 */
export const authGuard: CanActivateFn = (
  _route,
  state,
): Observable<boolean | UrlTree> => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth
    .ensureHydrated()
    .pipe(
      map(() =>
        auth.isAuthenticated()
          ? true
          : router.createUrlTree(
              ['/login'],
              state.url === '/' ? {} : { queryParams: { retour: state.url } },
            ),
      ),
    );
};
