import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { isUnauthorized } from '../http/api-error';
import { AuthService } from './auth.service';
import { loginRedirect } from './safe-return-path';
import { requiresSession } from './session-guards';

/**
 * Single web rule for a lost session (DT-047): a 401 clears the local session
 * (`clearLocalSession`, push unsubscription included) and, when the active
 * route requires a session, goes to `/login?retour=<current URL>` (DT-039).
 *
 * Acts only when a user was signed in when the request was sent, the session
 * marker has not changed since (no logout, new login or password change in
 * between) and no explicit logout is in progress. So the login, register and
 * hydration 401s, a late 401 of a previous session and concurrent 401s after
 * the first one are all ignored, without any URL exclusion list. Observes
 * only: the error always reaches the caller.
 */
export const sessionExpiryInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const signedIn = auth.isAuthenticated();
  const marker = auth.sessionMarker();
  return next(req).pipe(
    tap({
      error: (err: unknown) => {
        if (
          !signedIn ||
          !isUnauthorized(err) ||
          auth.isClosing() ||
          auth.sessionMarker() !== marker
        ) {
          return;
        }
        auth.clearLocalSession();
        if (requiresSession(router.routerState.snapshot.root)) {
          void router.navigateByUrl(loginRedirect(router, router.url));
        }
      },
    }),
  );
};
