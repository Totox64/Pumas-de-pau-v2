import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Guard of the home route `/`: while the home page is not developed, an
 * account holding **any** role lands on `/evenements`. Visitors and accounts
 * without a role stay on `/` (welcome page / "waiting for access" banner).
 * Redirection UX only (DT-006). Deliberately not a session guard
 * (`markSessionGuard`): `/` stays public.
 */
export const landingGuard: CanActivateFn = (): Observable<
  boolean | UrlTree
> => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth
    .ensureHydrated()
    .pipe(
      map(() =>
        auth.roles().length > 0 ? router.createUrlTree(['/evenements']) : true,
      ),
    );
};
