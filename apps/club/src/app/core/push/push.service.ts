import { HttpClient } from '@angular/common/http';
import {
  Injectable,
  InjectionToken,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import type {
  PushPublicKeyResponse,
  PushSubscriptionRequest,
  PushTestRequest,
  PushUnsubscribeRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';
import { InstallationService } from '../pwa/installation.service';
import { CLOSE_DISPLAYED_NOTIFICATIONS } from './displayed-notifications';
import { setManuallyDisabled } from './push-device-markers';

/**
 * Maximum delay for reading the subscription and for the DELETE in
 * {@link PushService.unsubscribeOnLogout}: guarantees that this unsubscription
 * always terminates, even when it keeps running in the background once the
 * logout wait budget (`AuthService`) is exceeded.
 */
export const UNSUBSCRIBE_TIMEOUT_MS = 3000;

/**
 * Maximum delay for the DELETE of {@link PushService.disable}: longer than
 * {@link UNSUBSCRIBE_TIMEOUT_MS}, the user waits for the outcome of their
 * click.
 */
export const DISABLE_TIMEOUT_MS = 15000;

/**
 * Maximum delay for the browser to create the subscription
 * (`pushManager.subscribe`) once the permission is granted: some browsers
 * never answer (neither success nor error).
 */
export const SUBSCRIBE_TIMEOUT_MS = 15000;

/**
 * Maximum wait for a service worker to take control of the page before the
 * subscription (see {@link SERVICE_WORKER_CONTROL}).
 */
export const SERVICE_WORKER_CONTROL_TIMEOUT_MS = 60000;

/**
 * The browser did not create the subscription within
 * {@link SUBSCRIBE_TIMEOUT_MS}, or no service worker took control of the page
 * (see {@link SERVICE_WORKER_CONTROL}).
 */
export class SubscriptionTimeoutError extends Error {
  constructor() {
    super("Le navigateur n'a pas répondu à la demande d'abonnement push.");
    this.name = 'SubscriptionTimeoutError';
  }
}

/**
 * Resolves once a service worker controls the page (immediately if it already
 * does, or if the browser has no service worker API). `SwPush` only reaches
 * the push registration through the controlling worker: on a very first visit
 * (ngsw registered up to 30 s after stabilisation), a subscription requested
 * earlier would wait out {@link SUBSCRIBE_TIMEOUT_MS} for nothing. Rejects
 * with {@link SubscriptionTimeoutError} at once when an activated worker does
 * not control the page (hard reload: no control before the next navigation),
 * otherwise after {@link SERVICE_WORKER_CONTROL_TIMEOUT_MS}.
 */
export const SERVICE_WORKER_CONTROL = new InjectionToken<() => Promise<void>>(
  'SERVICE_WORKER_CONTROL',
  { providedIn: 'root', factory: () => defaultServiceWorkerControl },
);

/** Exclusive states of the /notifications page (DF-008, mockup 02-04). */
export type PushState =
  | 'unsupported'
  | 'ios-not-installed'
  | 'permission-denied'
  | 'disabled'
  | 'enabled';

export interface RegisterOptions {
  /**
   * A failure leaves alone a browser subscription older than the attempt
   * (startup, DF-008): a device that was receiving keeps receiving. Not for a
   * login: that subscription may belong to another account.
   */
  readonly keepExisting?: boolean;
}

/**
 * Endpoint the browser held before an activation that keeps it: `null` for
 * none (or nothing to keep), `undefined` when it could not be read.
 */
type ExistingEndpoint = string | null | undefined;

/** An unreadable previous state counts as kept: it may be a working device. */
function isKept(endpoint: string, existing: ExistingEndpoint): boolean {
  return existing === undefined || endpoint === existing;
}

/** `pushManager.subscribe` with another VAPID key than the subscription held. */
function isKeyMismatch(cause: unknown): boolean {
  return cause instanceof DOMException && cause.name === 'InvalidStateError';
}

/**
 * Wraps `SwPush` (ngsw — no custom service worker, DT-038) and the
 * `/api/push/*` API. The state is a UX mirror; the source of truth for the
 * subscription is `PushManager` in the browser + the `push_subscriptions`
 * table on the server.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly swPush = inject(SwPush);
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly installation = inject(InstallationService);
  private readonly serviceWorkerControl = inject(SERVICE_WORKER_CONTROL);
  private readonly closeDisplayedNotifications = inject(
    CLOSE_DISPLAYED_NOTIFICATIONS,
  );

  /** `Notification.permission`, re-read on demand (tab refocus). */
  private readonly permission = signal<NotificationPermission | 'absent'>(
    readPermission(),
  );

  /** Current browser subscription; empty stream when the SW is inactive. */
  private readonly subscription = this.swPush.isEnabled
    ? toSignal(this.swPush.subscription, { initialValue: null })
    : signal<PushSubscription | null>(null).asReadonly();

  readonly state = computed<PushState>(() => {
    if (
      this.installation.plateforme() === 'ios' &&
      !this.installation.estInstallee()
    ) {
      // Before 'unsupported': iOS Safari outside a PWA does not expose the API.
      return 'ios-not-installed';
    }
    if (!this.swPush.isEnabled || this.permission() === 'absent') {
      return 'unsupported';
    }
    if (this.permission() === 'denied') return 'permission-denied';
    return this.subscription() ? 'enabled' : 'disabled';
  });

  /**
   * Activation in progress, shared by every concurrent caller (login trigger,
   * /notifications page): it alone decides about the subscription. `null`
   * once settled or cancelled, so a later call starts a new attempt.
   */
  private activation: Promise<boolean> | null = null;

  /** {@link disable} in progress: no activation starts until it settles. */
  private deactivation: Promise<void> | null = null;

  /**
   * Incremented by {@link cancelActivation}: an activation started under an
   * older value is cancelled.
   */
  private generation = 0;

  /** Endpoint registered on the server by the last successful activation. */
  private registeredEndpoint: string | null = null;

  refreshPermission(): void {
    this.permission.set(readPermission());
  }

  /**
   * Permission must already be granted. Subscribes this browser (or reuses
   * its subscription) and registers it for the signed-in account
   * (PUT /push/abonnement). Single flight: concurrent calls share one
   * promise. Waits for {@link SERVICE_WORKER_CONTROL}, then bounds the
   * browser subscription by {@link SUBSCRIBE_TIMEOUT_MS}. Resolves `true`
   * once registered, after lifting the device's "manually disabled" marker.
   * Resolves `false` when cancelled by {@link disable},
   * {@link unsubscribeOnLogout} or {@link unsubscribeLocally}, or when called
   * while {@link disable} is in progress: nothing registered, marker
   * untouched, no error to display. Rejects on timeout or HTTP failure, after
   * rolling back the browser subscription (see {@link RegisterOptions} for the
   * one it may keep). A call that joins an activation in flight runs under the
   * options of that activation.
   */
  register(options: RegisterOptions = {}): Promise<boolean> {
    // Nothing would cancel an activation started after `cancelActivation()`:
    // it would undo the deactivation and lift the marker set by its caller.
    if (this.deactivation) return Promise.resolve(false);
    if (!this.activation) {
      const run: Promise<boolean> = this.subscribeAndRegister(
        options.keepExisting === true,
      ).finally(() => {
        // A cancelled run must not detach the attempt that replaced it.
        if (this.activation === run) this.activation = null;
        this.refreshPermission();
      });
      this.activation = run;
    }
    return this.activation;
  }

  /**
   * Permission → {@link register}. Resolves `true` once registered, `false`
   * when the prompt is denied or dismissed without a choice (`state` reflects
   * a denial), or when {@link register} does: no error to display.
   */
  async enable(): Promise<boolean> {
    try {
      // Prompt first, synchronously within the call (browsers only open it
      // during a user gesture), and outside the timeout: the user answers at
      // their own pace; only the subscription that follows is bounded by
      // SUBSCRIBE_TIMEOUT_MS.
      if (Notification.permission !== 'granted') {
        const choice = await Notification.requestPermission();
        if (choice !== 'granted') return false;
      }
      return await this.register();
    } finally {
      this.refreshPermission();
    }
  }

  /**
   * Re-checks the generation after each await: once cancelled, no PUT, the
   * marker and `registeredEndpoint` are left alone, and what this attempt
   * did is undone ({@link rollBackCancelled}).
   */
  private async subscribeAndRegister(keepExisting: boolean): Promise<boolean> {
    const generation = this.generation;
    const cancelled = () => generation !== this.generation;
    let endpoint: string | null = null;
    let rollBackOnFailure = !keepExisting;
    try {
      const { publicKey } = await firstValueFrom(
        this.http.get<PushPublicKeyResponse>(
          `${this.baseUrl}/push/cle-publique`,
          { withCredentials: true },
        ),
      );
      if (cancelled()) return false;
      // The subscription timeout only starts once SwPush can reach the
      // push registration.
      await this.serviceWorkerControl();
      if (cancelled()) return false;
      const existing = keepExisting ? await this.readEndpoint() : null;
      if (cancelled()) return false;
      const subscription = await this.subscribeWithinTimeout(
        publicKey,
        existing,
      );
      endpoint = subscription.endpoint;
      rollBackOnFailure = !isKept(endpoint, existing);
      if (cancelled()) {
        await this.rollBackCancelled(endpoint, false);
        return false;
      }
      const json = subscription.toJSON();
      const body: PushSubscriptionRequest = {
        endpoint: json.endpoint as string,
        p256dh: json.keys?.['p256dh'] as string,
        auth: json.keys?.['auth'] as string,
      };
      await firstValueFrom(
        this.http.put(`${this.baseUrl}/push/abonnement`, body, {
          withCredentials: true,
        }),
      );
      if (cancelled()) {
        await this.rollBackCancelled(endpoint, true);
        return false;
      }
      this.registeredEndpoint = endpoint;
      setManuallyDisabled(false);
      return true;
    } catch (cause) {
      if (cancelled()) {
        // The failure no longer concerns anyone. Before the subscription,
        // the canceller already unsubscribed the browser (and a late
        // subscription is cancelled by `subscribeWithinTimeout`).
        if (endpoint !== null) await this.rollBackCancelled(endpoint, false);
        return false;
      }
      // Failure before or after the browser subscription (public key, PUT,
      // expired session): do not leave a device subscribed in the browser but
      // unknown to the server, including a late subscription from a previous
      // attempt left to this one. Exception: the subscription kept by
      // `keepExisting`, unless the browser refuses to reuse it (VAPID key
      // changed): dropped, the next attempt creates a valid one. The exceeded
      // timeout is handled separately (`subscribeWithinTimeout`). Rollback
      // through `swPush.unsubscribe()` (not `subscription.unsubscribe()`): it
      // is the one that pushes `null` on `subscriptionChanges`/`subscription`
      // and thus brings `state` back to 'disabled' (`subscription.unsubscribe()`
      // unsubscribes the PushManager but does not notify SwPush).
      if (
        (rollBackOnFailure || isKeyMismatch(cause)) &&
        !(cause instanceof SubscriptionTimeoutError)
      ) {
        try {
          await this.swPush.unsubscribe();
        } catch {
          // The rollback failed (not subscribed, SW inactive...): never mask
          // the original error with the rollback one.
        }
      }
      throw cause;
    }
  }

  /**
   * Undoes what a cancelled activation did: its server registration when
   * the PUT went through (best effort DELETE bounded by
   * {@link UNSUBSCRIBE_TIMEOUT_MS}), then the browser subscription. Never
   * rejects. Entirely left alone when a newer activation is in flight or
   * registered this endpoint: the browser holding a single subscription, it
   * belongs to that activation (whose PUT reassigns the endpoint server
   * side). The browser is not unsubscribed either when it now holds another
   * endpoint: the canceller unsubscribed this one, and the current
   * subscription belongs to a newer activation.
   */
  private async rollBackCancelled(
    endpoint: string,
    registered: boolean,
  ): Promise<void> {
    const superseded = () =>
      this.activation !== null || this.registeredEndpoint === endpoint;
    const replacedInBrowser = () => {
      const current = this.subscription();
      return current !== null && current.endpoint !== endpoint;
    };
    if (superseded()) return;
    if (registered) {
      const body: PushUnsubscribeRequest = { endpoint };
      try {
        await firstValueFrom(
          this.http
            .delete(`${this.baseUrl}/push/abonnement`, {
              body,
              withCredentials: true,
            })
            .pipe(timeout(UNSUBSCRIBE_TIMEOUT_MS)),
        );
      } catch {
        // Session closed or server unreachable: the orphan row is purged on
        // first send (404/410 once the browser is unsubscribed).
      }
      if (superseded()) return;
    }
    if (replacedInBrowser()) return;
    try {
      await this.swPush.unsubscribe();
    } catch {
      // Already unsubscribed or SW unavailable.
    }
  }

  /**
   * Cancels the activation in flight (see {@link register}) and drops the
   * shared reference, so that a later call starts a fresh attempt.
   */
  private cancelActivation(): void {
    this.generation++;
    this.activation = null;
  }

  /**
   * `swPush.requestSubscription` bounded by {@link SUBSCRIBE_TIMEOUT_MS}. A
   * subscription arriving after the timeout is cancelled as soon as it is
   * created (the device must not stay subscribed in the browser without being
   * known to the server), unless it is the `existing` one to keep, it is
   * already registered or an activation is in progress: the browser sharing a
   * single subscription, that activation registers or cancels it.
   */
  private async subscribeWithinTimeout(
    serverPublicKey: string,
    existing: ExistingEndpoint,
  ): Promise<PushSubscription> {
    const request = this.swPush.requestSubscription({ serverPublicKey });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new SubscriptionTimeoutError()),
        SUBSCRIBE_TIMEOUT_MS,
      );
    });
    try {
      return await Promise.race([request, timedOut]);
    } catch (cause) {
      if (cause instanceof SubscriptionTimeoutError) {
        request
          .then((late) =>
            this.activation !== null ||
            isKept(late.endpoint, existing) ||
            late.endpoint === this.registeredEndpoint
              ? undefined
              : this.swPush.unsubscribe(),
          )
          .catch(() => undefined);
      }
      throw cause;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Removes this browser's subscription on the server, then in the browser.
   * Waits first for an activation in flight (bounded by
   * {@link UNSUBSCRIBE_TIMEOUT_MS}), then cancels it if still running: it
   * must neither register the device again nor lift the "manually disabled"
   * marker set by the caller once this resolves. Single flight, and
   * {@link register} is refused meanwhile. Rejects when the DELETE fails or
   * exceeds {@link DISABLE_TIMEOUT_MS}, or when the browser stays subscribed.
   */
  disable(): Promise<void> {
    this.deactivation ??= this.unsubscribeDevice().finally(() => {
      this.deactivation = null;
    });
    return this.deactivation;
  }

  private async unsubscribeDevice(): Promise<void> {
    if (this.activation) await this.activationSettled(UNSUBSCRIBE_TIMEOUT_MS);
    this.cancelActivation();
    const subscription = this.subscription();
    if (!subscription) return;
    const body: PushUnsubscribeRequest = { endpoint: subscription.endpoint };
    await firstValueFrom(
      this.http
        .delete(`${this.baseUrl}/push/abonnement`, {
          body,
          withCredentials: true,
        })
        .pipe(timeout(DISABLE_TIMEOUT_MS)),
    );
    this.registeredEndpoint = null;
    try {
      await this.swPush.unsubscribe();
    } catch (cause) {
      // Already unsubscribed meanwhile (logout, cancelled activation rolled
      // back): the device is disabled, as requested.
      if (this.subscription()) throw cause;
    }
  }

  /**
   * Logout (DF-008, shared device): closes the notifications still displayed
   * (their answer buttons act for this account, DT-065; bounded by
   * {@link UNSUBSCRIBE_TIMEOUT_MS}, run alongside the rest), removes this
   * browser's subscription on the server while the session is valid, then in
   * the browser (even if the DELETE failed). Reads the real subscription
   * through `SwPush.subscription` (the `state` mirror may not have received it
   * yet).
   * Best effort, never rejects. Waits first for an activation in flight
   * (its subscription is removed too), then cancels it if still running
   * (see {@link register}). That wait, reading the subscription
   * and the DELETE are each bounded by {@link UNSUBSCRIBE_TIMEOUT_MS}; the final
   * `swPush.unsubscribe()` (local to the browser) is not. The logout wait
   * time is bounded by the caller (`AuthService`'s
   * `LOGOUT_UNSUBSCRIBE_BUDGET_MS`).
   */
  async unsubscribeOnLogout(): Promise<void> {
    const closing = this.closeNotificationsWithin(UNSUBSCRIBE_TIMEOUT_MS);
    try {
      await this.removeSubscription();
    } finally {
      await closing;
    }
  }

  /** Best effort, never rejects; gives up after `maxMs`. */
  private async closeNotificationsWithin(maxMs: number): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.closeDisplayedNotifications(),
        new Promise<void>((resolve) => (timer = setTimeout(resolve, maxMs))),
      ]);
    } catch {
      // Service worker unavailable: nothing displayed to close.
    } finally {
      clearTimeout(timer);
    }
  }

  private async removeSubscription(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    // A subscription created by an activation still in flight must be
    // removed too: wait for it (bounded) before reading the subscription.
    if (this.activation) await this.activationSettled(UNSUBSCRIBE_TIMEOUT_MS);
    this.cancelActivation();
    const subscription = await this.readSubscription();
    if (!subscription) return; // None, or nothing safe to unsubscribe.
    const body: PushUnsubscribeRequest = { endpoint: subscription.endpoint };
    try {
      await firstValueFrom(
        this.http
          .delete(`${this.baseUrl}/push/abonnement`, {
            body,
            withCredentials: true,
          })
          .pipe(timeout(UNSUBSCRIBE_TIMEOUT_MS)),
      );
    } catch {
      // Server unreachable: the orphan subscription will be purged on first
      // send (404/410 from the push service once the browser is unsubscribed).
    }
    this.registeredEndpoint = null;
    try {
      await this.swPush.unsubscribe();
    } catch {
      // Already unsubscribed or SW unavailable: the logout goes on.
    }
  }

  /**
   * The real subscription of the browser (the `state` mirror may lag), `null`
   * when there is none, `undefined` when the service worker does not answer
   * within {@link UNSUBSCRIBE_TIMEOUT_MS}.
   */
  private readSubscription(): Promise<PushSubscription | null | undefined> {
    return firstValueFrom(
      this.swPush.subscription.pipe(
        timeout(UNSUBSCRIBE_TIMEOUT_MS),
        catchError(() => of(undefined)),
      ),
      { defaultValue: undefined },
    );
  }

  private async readEndpoint(): Promise<ExistingEndpoint> {
    const subscription = await this.readSubscription();
    return subscription ? subscription.endpoint : subscription;
  }

  /** Resolves once the activation in flight settles, or after `maxMs`. */
  private async activationSettled(maxMs: number): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.activation?.catch(() => undefined),
        new Promise<void>((resolve) => (timer = setTimeout(resolve, maxMs))),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * **Local** unsubscription of this browser, without a server call: for a
   * session already revoked on the server (the DELETE would answer 401). The
   * orphan D1 row is purged on first send (404/410 from the push service).
   * Cancels the activation in flight (see {@link register}) and closes the
   * notifications still displayed, like {@link unsubscribeOnLogout}: an
   * expired session leaves their answer links valid (DT-065). Best effort,
   * never rejects.
   */
  async unsubscribeLocally(): Promise<void> {
    this.cancelActivation();
    const closing = this.closeNotificationsWithin(UNSUBSCRIBE_TIMEOUT_MS);
    try {
      await this.unsubscribeBrowser();
    } finally {
      await closing;
    }
  }

  private async unsubscribeBrowser(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    this.registeredEndpoint = null;
    try {
      await this.swPush.unsubscribe();
    } catch {
      // Not subscribed or SW unavailable: nothing to unsubscribe.
    }
  }

  /** 202 = accepted (best effort); a 404 signals a lost subscription. */
  async sendTest(): Promise<void> {
    const subscription = this.subscription();
    if (!subscription) return;
    const body: PushTestRequest = { endpoint: subscription.endpoint };
    await firstValueFrom(
      this.http.post(`${this.baseUrl}/push/test`, body, {
        withCredentials: true,
      }),
    );
  }
}

function defaultServiceWorkerControl(): Promise<void> {
  const container =
    typeof navigator === 'undefined' ? undefined : navigator.serviceWorker;
  if (!container || container.controller) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const settle = (outcome: () => void) => {
      clearTimeout(timer);
      container.removeEventListener('controllerchange', onControllerChange);
      outcome();
    };
    const onControllerChange = () => settle(resolve);
    const timer = setTimeout(
      () => settle(() => reject(new SubscriptionTimeoutError())),
      SERVICE_WORKER_CONTROL_TIMEOUT_MS,
    );
    container.addEventListener('controllerchange', onControllerChange);
    // An activated worker has already claimed its clients: if it does not
    // control this page, only the next navigation will (hard reload).
    container
      .getRegistration()
      .then((registration) => {
        if (
          !container.controller &&
          registration?.active?.state === 'activated'
        ) {
          settle(() => reject(new SubscriptionTimeoutError()));
        }
      })
      .catch(() => undefined);
  });
}

function readPermission(): NotificationPermission | 'absent' {
  return typeof Notification === 'undefined'
    ? 'absent'
    : Notification.permission;
}
