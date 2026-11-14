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
import { firstValueFrom, timeout } from 'rxjs';
import type {
  PushPublicKeyResponse,
  PushSubscriptionRequest,
  PushTestRequest,
  PushUnsubscribeRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';
import { InstallationService } from '../pwa/installation.service';
import { setManuallyDisabled } from './push-device-markers';

/**
 * Maximum delay for reading the subscription and for the DELETE in
 * {@link PushService.unsubscribeOnLogout}: guarantees that this unsubscription
 * always terminates, even when it keeps running in the background once the
 * logout wait budget (`AuthService`) is exceeded.
 */
export const UNSUBSCRIBE_TIMEOUT_MS = 3000;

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
   * once settled, so a later call starts a new attempt.
   */
  private activation: Promise<void> | null = null;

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
   * browser subscription by {@link SUBSCRIBE_TIMEOUT_MS}. On success, lifts
   * the device's "manually disabled" marker. Rejects (after rolling back the
   * browser subscription) on timeout or HTTP failure.
   */
  register(): Promise<void> {
    this.activation ??= this.subscribeAndRegister().finally(() => {
      this.activation = null;
      this.refreshPermission();
    });
    return this.activation;
  }

  /**
   * Permission → {@link register}. Resolves `true` once registered, `false`
   * when the prompt is denied or dismissed without a choice (`state` reflects
   * a denial, no error to display).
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
      await this.register();
      return true;
    } finally {
      this.refreshPermission();
    }
  }

  private async subscribeAndRegister(): Promise<void> {
    try {
      const { publicKey } = await firstValueFrom(
        this.http.get<PushPublicKeyResponse>(
          `${this.baseUrl}/push/cle-publique`,
          { withCredentials: true },
        ),
      );
      // The subscription timeout only starts once SwPush can reach the
      // push registration.
      await this.serviceWorkerControl();
      const subscription = await this.subscribeWithinTimeout(publicKey);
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
      this.registeredEndpoint = subscription.endpoint;
      setManuallyDisabled(false);
    } catch (cause) {
      // Failure before or after the browser subscription (public key, PUT,
      // expired session): do not leave a device subscribed in the browser but
      // unknown to the server, including a late subscription from a previous
      // attempt left to this one. The exceeded timeout is handled separately
      // (`subscribeWithinTimeout`). Rollback through `swPush.unsubscribe()`
      // (not `subscription.unsubscribe()`): it is the one that pushes `null`
      // on `subscriptionChanges`/`subscription` and thus brings `state` back
      // to 'disabled' (`subscription.unsubscribe()` unsubscribes the
      // PushManager but does not notify SwPush).
      if (!(cause instanceof SubscriptionTimeoutError)) {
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
   * `swPush.requestSubscription` bounded by {@link SUBSCRIBE_TIMEOUT_MS}. A
   * subscription arriving after the timeout is cancelled as soon as it is
   * created (the device must not stay subscribed in the browser without being
   * known to the server), unless it is already registered or an activation is
   * in progress: the browser sharing a single subscription, that activation
   * registers or cancels it.
   */
  private async subscribeWithinTimeout(
    serverPublicKey: string,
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
   * {@link UNSUBSCRIBE_TIMEOUT_MS}): its late PUT would otherwise register
   * the device again and lift the "manually disabled" marker set by the
   * caller once this resolves.
   */
  async disable(): Promise<void> {
    if (this.activation) await this.activationSettled(UNSUBSCRIBE_TIMEOUT_MS);
    const subscription = this.subscription();
    if (!subscription) return;
    const body: PushUnsubscribeRequest = { endpoint: subscription.endpoint };
    await firstValueFrom(
      this.http.delete(`${this.baseUrl}/push/abonnement`, {
        body,
        withCredentials: true,
      }),
    );
    this.registeredEndpoint = null;
    await this.swPush.unsubscribe();
  }

  /**
   * Logout (DF-008, shared device): removes this browser's subscription on
   * the server while the session is valid, then in the browser (even if the
   * DELETE failed). Reads the real subscription through
   * `SwPush.subscription` (the `state` mirror may not have received it yet).
   * Best effort, never rejects. Waits first for an activation in flight
   * (its subscription is removed too). That wait, reading the subscription
   * and the DELETE are each bounded by {@link UNSUBSCRIBE_TIMEOUT_MS}; the final
   * `swPush.unsubscribe()` (local to the browser) is not. The logout wait
   * time is bounded by the caller (`AuthService`'s
   * `LOGOUT_UNSUBSCRIBE_BUDGET_MS`).
   */
  async unsubscribeOnLogout(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    // A subscription created by an activation still in flight must be
    // removed too: wait for it (bounded) before reading the subscription.
    if (this.activation) await this.activationSettled(UNSUBSCRIBE_TIMEOUT_MS);
    let subscription: PushSubscription | null;
    try {
      subscription = await firstValueFrom(
        this.swPush.subscription.pipe(timeout(UNSUBSCRIBE_TIMEOUT_MS)),
      );
    } catch {
      return; // Service worker not ready: nothing safe to unsubscribe.
    }
    if (!subscription) return;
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
   * Best effort, never rejects.
   */
  async unsubscribeLocally(): Promise<void> {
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
