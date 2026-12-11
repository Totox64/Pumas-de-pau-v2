import { inject } from '@angular/core';
import {
  Router,
  type CanActivateFn,
  type RouterStateSnapshot,
  type UrlTree,
} from '@angular/router';
import { hasRole, type UserDto } from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { loginRedirect } from './safe-return-path';
import { markSessionGuard } from './session-guards';

type Viewer = Pick<UserDto, 'roles' | 'parentOfPlayer'> | null;

/** Any role, or parent of a player child. */
export function canSeeEvents(user: Viewer): boolean {
  return user !== null && (user.roles.length > 0 || user.parentOfPlayer);
}

/** Coach, player, or parent of a player child. */
export function canSeeAttendanceRates(user: Viewer): boolean {
  return (
    user !== null &&
    (hasRole(user.roles, 'coach') ||
      hasRole(user.roles, 'joueur') ||
      user.parentOfPlayer)
  );
}

/** Coach, player, or parent of a player child. */
export function canSeeStats(user: Viewer): boolean {
  return (
    user !== null &&
    (hasRole(user.roles, 'coach') ||
      hasRole(user.roles, 'joueur') ||
      user.parentOfPlayer)
  );
}

/**
 * Like `roleGuard`, on an arbitrary check of the session user: not logged in
 * → `/login?retour=<requested URL>`, check failed → `/access-denied`.
 * Redirection UX only (DT-006). Marked as a session guard.
 */
export function accessGuard(check: (user: Viewer) => boolean): CanActivateFn {
  return markSessionGuard(
    (_route, state: RouterStateSnapshot): Observable<boolean | UrlTree> => {
      const auth = inject(AuthService);
      const router = inject(Router);
      return auth.ensureHydrated().pipe(
        map(() => {
          if (check(auth.currentUser())) return true;
          return auth.isAuthenticated()
            ? router.createUrlTree(['/access-denied'])
            : loginRedirect(router, state.url);
        }),
      );
    },
  );
}
