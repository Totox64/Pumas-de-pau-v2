import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { hasRole, type Role } from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Garde de route par **rôle requis** (rôles indépendants, pas de hiérarchie),
 * alignée sur `requireRole` / `requireAnyRole` côté API. Avec une liste, **un
 * seul** des rôles suffit. UX de redirection uniquement (DT-006) :
 * non connecté → `/login`, connecté sans le rôle → `/access-denied`.
 */
export function roleGuard(role: Role | readonly Role[]): CanActivateFn {
  const required: readonly Role[] = Array.isArray(role) ? role : [role as Role];
  return (): Observable<boolean | UrlTree> => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.ensureHydrated().pipe(
      map(() => {
        if (required.some((r) => hasRole(auth.roles(), r))) return true;
        return router.createUrlTree(
          auth.isAuthenticated() ? ['/access-denied'] : ['/login'],
        );
      }),
    );
  };
}
