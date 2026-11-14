import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { RETURN_QUERY_PARAM, safeReturnPath } from './safe-return-path';

/**
 * "Visitors only" guard for `/login` and `/register`: a logged-in user has
 * nothing to do there and is sent to the `retour` page when it is safe
 * (DT-039), to `/` otherwise (landing redirect). Redirection UX only (DT-006).
 */
export const guestGuard: CanActivateFn = (
  route,
): Observable<boolean | UrlTree> => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.ensureHydrated().pipe(
    map(() => {
      if (!auth.isAuthenticated()) return true;
      const target = safeReturnPath(
        route.queryParamMap.get(RETURN_QUERY_PARAM),
      );
      return router.parseUrl(target);
    }),
  );
};
