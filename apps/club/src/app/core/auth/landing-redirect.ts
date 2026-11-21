import { inject } from '@angular/core';
import { Router, type RedirectFunction, type UrlTree } from '@angular/router';
import { map, type Observable } from 'rxjs';
import { canSeeEvents } from './access';
import { AuthService } from './auth.service';
import { loginRedirect } from './safe-return-path';

/**
 * `redirectTo` of the root `/`, which shows no page (DF-013): once the
 * session is hydrated, a visitor goes to `/login`, an account holding **any**
 * role, or parent of a player child, to `/evenements`, any other account to
 * `/en-attente`
 * ("waiting for access" banner). Single landing rule: every other way back to
 * the app (login, logout, default `retour`, `awaitingAccessGuard`) goes
 * through `/`. Redirection UX only (DT-006).
 */
export const landingRedirect: RedirectFunction = (): Observable<UrlTree> => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.ensureHydrated().pipe(
    map(() => {
      if (!auth.isAuthenticated()) return loginRedirect(router, '/');
      return router.createUrlTree([
        canSeeEvents(auth.currentUser()) ? '/evenements' : '/en-attente',
      ]);
    }),
  );
};
