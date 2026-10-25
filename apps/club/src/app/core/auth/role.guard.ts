import { inject } from '@angular/core';
import {
  Router,
  type CanActivateFn,
  type RouterStateSnapshot,
  type UrlTree,
} from '@angular/router';
import { hasRole, type Role } from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { loginRedirect } from './safe-return-path';
import { markSessionGuard } from './session-guards';

/**
 * Route guard on a **required role** (independent roles, no hierarchy),
 * aligned with `requireRole` / `requireAnyRole` on the API side. With a list,
 * **any one** of the roles is enough. Redirection UX only (DT-006): not
 * logged in → `/login?retour=<requested URL>` (without `retour` for `/`,
 * already the default value), logged in without the role → `/access-denied`.
 */
export function roleGuard(role: Role | readonly Role[]): CanActivateFn {
  const required: readonly Role[] = Array.isArray(role) ? role : [role as Role];
  return markSessionGuard(
    (_route, state: RouterStateSnapshot): Observable<boolean | UrlTree> => {
      const auth = inject(AuthService);
      const router = inject(Router);
      return auth.ensureHydrated().pipe(
        map(() => {
          if (required.some((r) => hasRole(auth.roles(), r))) return true;
          return auth.isAuthenticated()
            ? router.createUrlTree(['/access-denied'])
            : loginRedirect(router, state.url);
        }),
      );
    },
  );
}
