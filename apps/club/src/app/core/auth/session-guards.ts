import type { ActivatedRouteSnapshot, CanActivateFn } from '@angular/router';

/**
 * Guards that require a signed-in session (`authGuard`, `awaitingAccessGuard`,
 * `roleGuard(...)`).
 */
const sessionGuards = new WeakSet<CanActivateFn>();

/**
 * Marks `guard` as requiring a session, so that {@link requiresSession}
 * recognises the routes it protects without duplicating the route list.
 */
export function markSessionGuard<T extends CanActivateFn>(guard: T): T {
  sessionGuards.add(guard);
  return guard;
}

/**
 * True when a route of the active chain (`root` → `firstChild` …) carries a
 * guard marked by {@link markSessionGuard} in its `canActivate`. Only
 * `canActivate` is inspected: a session guard placed in `canMatch` or
 * `canActivateChild` would not be detected.
 */
export function requiresSession(root: ActivatedRouteSnapshot): boolean {
  for (
    let route: ActivatedRouteSnapshot | null = root;
    route;
    route = route.firstChild
  ) {
    const guards = route.routeConfig?.canActivate ?? [];
    if (guards.some((guard) => sessionGuards.has(guard as CanActivateFn))) {
      return true;
    }
  }
  return false;
}
