import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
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

/** The browser did not create the subscription within {@link SUBSCRIBE_TIMEOUT_MS}. */
export class SubscriptionTimeoutError extends Error {
  constructor() {
    super("Le navigateur n'a pas répondu à la demande d'abonnement push.");
    this.name = 'SubscriptionTimeoutError';
  }
}

/** Exclusive states of the /notifications page (spec §7, mockup 02-04). */
export type PushState =
  | 'unsupported'
  | 'ios-not-installed'
  | 'permission-denied'
  | 'disabled'
  | 'enabled';

/**
 * Wraps `SwPush` (ngsw — no custom service worker, spec §2) and the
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

  /** An activation is in progress: it alone decides about the subscription.
   * Only one `enable()` at a time (the page guarantees it through its own
   * state). */
  private activationInProgress = false;

  /** Endpoint registered on the server by the last successful activation. */
  private registeredEndpoint: string | null = null;

  refreshPermission(): void {
    this.permission.set(readPermission());
  }

  /**
   * Permission → browser subscription → server registration. Prompt denied or
   * dismissed without a choice: resolves doing nothing (`state` reflects a
   * denial, no error to display).
   */
  async enable(): Promise<void> {
    try {
      // Prompt first and outside the timeout: the user answers at their own
      // pace; only the subscription that follows is bounded by
      // SUBSCRIBE_TIMEOUT_MS.
      if (Notification.permission !== 'granted') {
        const choice = await Notification.requestPermission();
        if (choice !== 'granted') return;
      }
      this.activationInProgress = true;
      await this.subscribeAndRegister();
    } finally {
      this.activationInProgress = false;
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
            this.activationInProgress ||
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

  async disable(): Promise<void> {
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
   * Best effort, never rejects. Reading the subscription and the DELETE are
   * each bounded by {@link UNSUBSCRIBE_TIMEOUT_MS}; the final
   * `swPush.unsubscribe()` (local to the browser) is not. The logout wait
   * time is bounded by the caller (`AuthService`'s
   * `LOGOUT_UNSUBSCRIBE_BUDGET_MS`).
   */
  async unsubscribeOnLogout(): Promise<void> {
    if (!this.swPush.isEnabled) return;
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

function readPermission(): NotificationPermission | 'absent' {
  return typeof Notification === 'undefined'
    ? 'absent'
    : Notification.permission;
}
