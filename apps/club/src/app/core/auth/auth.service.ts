import { HttpClient } from '@angular/common/http';
import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import type { Observable } from 'rxjs';
import {
  catchError,
  defer,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  timeout,
} from 'rxjs';
import type {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  Role,
  UserDto,
} from '@pumas/shared-contracts';
import { isUnauthorized } from '../http/api-error';
import {
  CLOSE_DISPLAYED_NOTIFICATIONS,
  closeQuietly,
} from '../push/displayed-notifications';
import type { PushService } from '../push/push.service';
import { API_BASE_URL } from './api-base-url';

/**
 * Maximum wait for the push unsubscription on logout, module loading
 * included: past it, the logout goes ahead without waiting (DF-008).
 */
export const LOGOUT_UNSUBSCRIBE_BUDGET_MS = 1500;

/**
 * Session state + consumption of the auth API (US001-BACK): registration,
 * login, logout, hydration of the current profile (`GET /auth/me`).
 *
 * **Real authorisation stays server side** (DT-006): this state is only a
 * **reflection** used for UX (conditional display, navigation guard in
 * `roleGuard`) — never the source of truth.
 *
 * Does NOT hydrate automatically on load (no logic in the constructor and no
 * `APP_INITIALIZER`, so as not to pollute the `TestBed`s that reuse
 * `appConfig.providers`). Hydration is triggered explicitly, once at the real
 * bootstrap (`main.ts`) and lazily by the route guards through
 * {@link ensureHydrated} (covers a direct deep link to a protected route
 * before `main.ts` has finished).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly injector = inject(Injector);
  private readonly closeDisplayedNotifications = inject(
    CLOSE_DISPLAYED_NOTIFICATIONS,
  );

  private readonly userSignal = signal<UserDto | null>(null);

  /** Current user, or `null` when not signed in. */
  readonly currentUser = this.userSignal.asReadonly();

  /** Roles in effect (frozen in the session); `[]` outside a session or without role. */
  readonly roles = computed<readonly Role[]>(
    () => this.userSignal()?.roles ?? [],
  );

  /** True when a session is active. */
  readonly isAuthenticated = computed(() => this.userSignal() !== null);

  /** Caches the in-flight/resolved hydration observable (idempotence). */
  private hydration$: Observable<UserDto | null> | null = null;

  private marker = 0;
  private closing = false;

  /**
   * Client session marker (DT-048): changes on every login, every clearing
   * (logout, {@link clearLocalSession}) and on {@link sessionRenewed}. A 401
   * answering a request sent under a previous marker belongs to a session
   * that is already gone and must not clear the current one.
   */
  sessionMarker(): number {
    return this.marker;
  }

  /**
   * Signals a server-side rotation of the session cookie (password change:
   * called before sending the request and again on its 204): requests sent
   * before the mark may still answer 401 without the current session being
   * lost.
   */
  sessionRenewed(): void {
    this.marker++;
  }

  /** True while an explicit {@link logout} is in progress. */
  isClosing(): boolean {
    return this.closing;
  }

  /**
   * Registration (self-registration, DT-005). Does **not** sign in
   * automatically: the server sets no session cookie on this endpoint
   * (US001-BACK contract), the user must log in afterwards.
   */
  register(request: RegisterRequest): Observable<UserDto> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/auth/register`, request, {
        withCredentials: true,
      })
      .pipe(map((response) => response.user));
  }

  /** Login: updates the session state on success. */
  login(request: LoginRequest): Observable<UserDto> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/auth/login`, request, {
        withCredentials: true,
      })
      .pipe(
        map((response) => response.user),
        tap((user) => {
          this.userSignal.set(user);
          this.marker++;
        }),
      );
  }

  /**
   * Logout: first unsubscribes this device from push notifications (DF-008,
   * shared device — session still valid for the DELETE, best effort), waiting
   * no longer than {@link LOGOUT_UNSUBSCRIBE_BUDGET_MS}; then closes the
   * session and clears the local state **if the call succeeds**. On failure,
   * the cookie and the server session may survive: the UI must not show
   * itself as signed out. {@link isClosing} is true for its whole duration.
   */
  logout(): Observable<void> {
    return defer(() => {
      this.closing = true;
      return this.withPushService((push) => push.unsubscribeOnLogout());
    }).pipe(
      // Budget exceeded: the logout goes ahead, the unsubscription (bounded
      // on its own side) carries on in the background.
      timeout({
        first: LOGOUT_UNSUBSCRIBE_BUDGET_MS,
        with: () => of(undefined),
      }),
      switchMap(() =>
        this.http.post<void>(`${this.baseUrl}/auth/logout`, null, {
          withCredentials: true,
        }),
      ),
      tap(() => this.clearLocalState()),
      finalize(() => (this.closing = false)),
    );
  }

  /** Clears the local session state without a server call. Reserved for cases
   * where the session is **already revoked server side** (change of one's own
   * roles, DT-032) and only the local reflection remains to be cleaned. Also
   * unsubscribes this device from push notifications (DF-008), locally only
   * (a DELETE would answer 401), without waiting for it. */
  clearLocalSession(): void {
    this.clearLocalState();
    void this.withPushService((push) => push.unsubscribeLocally());
  }

  private clearLocalState(): void {
    this.userSignal.set(null);
    this.marker++;
    // Session known to be closed: no need to re-check it server side, a
    // future hydration is short-circuited.
    this.hydration$ = of(null);
  }

  /**
   * `PushService` loaded and resolved on demand: dynamic `import()` to keep
   * it in the lazy /notifications chunk, out of the initial bundle (DT-022);
   * resolved through the `Injector` rather than as a field so as not to
   * subscribe `SwPush` at startup nor require it everywhere `AuthService` is
   * injected. `PushService` does not depend on `AuthService`: no cycle.
   * Never rejects.
   */
  private async withPushService(
    action: (push: PushService) => Promise<void>,
  ): Promise<void> {
    try {
      const module = await import('../push/push.service');
      await action(this.injector.get(module.PushService));
    } catch {
      // Unreachable chunk, `SwPush` not provided (tests, no SW): the
      // session closes normally.
    }
  }

  /**
   * Hydrates the session state from the server (`GET /auth/me`), **at most
   * once**: idempotent, does not relaunch an HTTP request if already resolved
   * (or in flight) — later calls replay the last result. Never throws:
   * resolves to `null` when the server answers 401 (not signed in), and then
   * closes the notifications still displayed (DT-065, best effort).
   */
  ensureHydrated(): Observable<UserDto | null> {
    if (!this.hydration$) {
      this.hydration$ = this.fetchCurrentUser();
    }
    return this.hydration$;
  }

  /**
   * Relaunches `GET /auth/me` ignoring the hydration cache (e.g. after the
   * profile changed the email) and updates the current user. Never throws.
   * On 401 the session is gone: `null` is returned and the global 401
   * interceptor owns clearing the local session. On any other failure
   * (network, 5xx) the previous user and cache are kept and the current user
   * is emitted, so a transient error never signs the user out. The request
   * fires on subscription.
   */
  refresh(): Observable<UserDto | null> {
    return this.http
      .get<AuthResponse>(`${this.baseUrl}/auth/me`, {
        withCredentials: true,
      })
      .pipe(
        map((response) => response.user),
        tap((user) => {
          this.userSignal.set(user);
          // Replace the cache once settled, so later `ensureHydrated()` calls
          // replay the fresh value instead of a stale one.
          this.hydration$ = of(user);
        }),
        catchError((error: unknown) => {
          if (isUnauthorized(error)) {
            return of(null);
          }
          return of(this.userSignal());
        }),
      );
  }

  private fetchCurrentUser(): Observable<UserDto | null> {
    return this.http
      .get<AuthResponse>(`${this.baseUrl}/auth/me`, {
        withCredentials: true,
      })
      .pipe(
        map((response) => response.user),
        tap((user) => this.userSignal.set(user)),
        catchError((error: unknown) => {
          this.userSignal.set(null);
          // No session on this device: the notifications still displayed
          // belong to a gone session, their answer links stay valid (DT-065).
          // Not on a network error: the session may be valid.
          if (isUnauthorized(error)) {
            closeQuietly(this.closeDisplayedNotifications);
          }
          return of(null);
        }),
        shareReplay(1),
      );
  }
}
