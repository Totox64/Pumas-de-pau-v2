import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { loginRedirect } from './safe-return-path';
import { markSessionGuard } from './session-guards';

/**
 * "Logged in" guard (no role required: self-registration creates role-less
 * accounts, DT-005), aligned with `requireAuth` on the API side. Redirection
 * UX only (DT-006): when not logged in → `/login?retour=<requested URL>`
 * (without `retour` for `/`, already the default value). Marked as a session
 * guard (`requiresSession`).
 */
export const authGuard: CanActivateFn = markSessionGuard(
  (_route, state): Observable<boolean | UrlTree> => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth
      .ensureHydrated()
      .pipe(
        map(() =>
          auth.isAuthenticated() ? true : loginRedirect(router, state.url),
        ),
      );
  },
);
