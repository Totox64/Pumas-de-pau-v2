import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import {
  PUSH_ERROR_CODES,
  PUSH_TEST_MIN_INTERVAL_MS,
} from '@pumas/shared-contracts';
import { fromEvent } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import { APP_ICON, type Os } from '../../core/pwa/installation-guide';
import { InstallationService } from '../../core/pwa/installation.service';
import { Page } from '../../shared/page/page';
import { setManuallyDisabled } from '../../core/push/push-device-markers';
import {
  SubscriptionTimeoutError,
  PushService,
} from '../../core/push/push.service';

/**
 * "Notifications" page (/notifications, spec §7, mockup screens 02-04):
 * Web Push setting specific to this device. Only one panel is shown at a
 * time, driven by `PushService.state`. Lazy route reserved for signed-in
 * users (`authGuard`): the Material imports below do not weigh on the
 * initial bundle (DT-022).
 */
@Component({
  selector: 'app-notifications',
  imports: [MatButton, MatIcon, Page, RouterLink],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss',
})
export class Notifications {
  protected readonly push = inject(PushService);
  private readonly installation = inject(InstallationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly state = this.push.state;
  protected readonly appIcon = APP_ICON;
  /** Deep link to the iOS guide of /installation (`?os=`). */
  protected readonly iosGuideParams: { readonly os: Os } = { os: 'ios' };
  protected readonly activating = signal(false);
  protected readonly deactivating = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly testSent = signal(false);
  protected readonly testLocked = signal(false);
  /** Unlock timer of the test button, cancelled if the page is left. */
  private unlockTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * `unsupported` covers two cases: the browser lacks the Push API (old or
   * exotic browser), or the API exists but no service worker is active
   * (private window, blocked service worker, dev server). Only the first one
   * calls for another browser; the second one gets a "for now" message.
   */
  protected readonly pushApiMissing =
    typeof globalThis.PushManager === 'undefined' ||
    typeof globalThis.Notification === 'undefined';

  /** Platform block of the "permission denied" guide (only one shown). */
  protected readonly platformGuide = computed<
    'android' | 'ios-installed' | 'desktop'
  >(() => {
    if (this.installation.plateforme() === 'android') return 'android';
    if (this.installation.plateforme() === 'ios') return 'ios-installed';
    return 'desktop';
  });

  constructor() {
    // The permission may change in the browser settings while the tab is
    // hidden: re-read it on return (mockup screen 04 C).
    fromEvent(document, 'visibilitychange')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.push.refreshPermission());
    this.destroyRef.onDestroy(() => clearTimeout(this.unlockTimer));
  }

  protected async enable(): Promise<void> {
    this.error.set(null);
    this.activating.set(true);
    try {
      await this.push.enable();
    } catch (cause) {
      if (cause instanceof SubscriptionTimeoutError) {
        this.error.set(
          "Ce navigateur n'a pas répondu à la demande d'abonnement. " +
            'Réessayez, ou utilisez un autre navigateur (Chrome, Firefox, Edge).',
        );
      } else if (this.push.state() !== 'permission-denied') {
        // Defence: permission revoked during the attempt, the
        // `permission-denied` state already shows its guide; otherwise:
        this.error.set(
          "L'activation n'a pas abouti. Vérifiez votre connexion et réessayez.",
        );
      }
    } finally {
      this.activating.set(false);
    }
  }

  protected async disable(): Promise<void> {
    // Guard on top of `disabled`: a second event arriving before change
    // detection does not trigger another DELETE.
    if (this.deactivating()) return;
    this.error.set(null);
    this.testSent.set(false);
    this.deactivating.set(true);
    try {
      await this.push.disable();
      // Only this click records the choice on the device (not the logout nor
      // the resynchronisation of `sendTest`): the login activation skips it.
      setManuallyDisabled(true);
    } catch {
      this.error.set(
        "La désactivation n'a pas abouti. Vérifiez votre connexion et réessayez.",
      );
    } finally {
      this.deactivating.set(false);
    }
  }

  protected async sendTest(): Promise<void> {
    // Guard on top of `disabled`: a double click arriving before change
    // detection does not send again (the second one would be rejected with 429).
    if (this.testLocked()) return;
    this.error.set(null);
    // Removed before the new send: the role="status" region stays mounted
    // (reliable announcement), but a second success must reinsert the message
    // in it to be announced again, not just leave it in place unchanged.
    this.testSent.set(false);
    this.testLocked.set(true);
    // The server only timestamps an accepted send; a 429 signals a recent
    // timestamp. Any other failure (network, 5xx, 404) sets none, except a
    // response lost after acceptance: the next 429 catches it up.
    let stampedByServer = true;
    try {
      await this.push.sendTest();
      // Announced by the message's role="status" region (only once).
      this.testSent.set(true);
    } catch (cause) {
      this.testSent.set(false);
      const code = apiErrorCode(cause);
      stampedByServer = code === PUSH_ERROR_CODES.TEST_RATE_LIMITED;
      if (code === PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND) {
        // Subscription purged server-side: resynchronise the browser.
        await this.push.disable().catch(() => undefined);
        this.error.set(
          "Cet appareil n'était plus inscrit. Réactivez les notifications.",
        );
      } else if (code === PUSH_ERROR_CODES.TEST_RATE_LIMITED) {
        this.error.set('Patientez quelques secondes avant un nouvel essai.');
      } else {
        this.error.set(
          "L'envoi n'a pas abouti. Vérifiez votre connexion et réessayez.",
        );
      }
    } finally {
      if (this.destroyRef.destroyed) {
        // Page left during the send: nothing to unlock.
      } else if (stampedByServer) {
        // Interval counted from the response: the server timestamp always
        // precedes it, so the button never unlocks before the API accepts a
        // new send from this screen.
        this.unlockTimer = setTimeout(
          () => this.testLocked.set(false),
          PUSH_TEST_MIN_INTERVAL_MS,
        );
      } else {
        // Nothing timestamped: a new attempt would be accepted right away.
        this.testLocked.set(false);
      }
    }
  }
}
