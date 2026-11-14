import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { loginRedirect } from './safe-return-path';
import { markSessionGuard } from './session-guards';

/**
 * Guard of `/en-attente` (DF-013): reserved to a logged-in account **without
 * a role**. An account holding a role is sent back to `/`, whose
 * `landingRedirect` picks its page; a visitor goes to
 * `/login?retour=<requested URL>`. Redirection UX only (DT-006). Marked as a
 * session guard (`requiresSession`).
 */
export const awaitingAccessGuard: CanActivateFn = markSessionGuard(
  (_route, state): Observable<boolean | UrlTree> => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.ensureHydrated().pipe(
      map(() => {
        if (!auth.isAuthenticated()) return loginRedirect(router, state.url);
        return auth.roles().length > 0 ? router.createUrlTree(['/']) : true;
      }),
    );
  },
);
