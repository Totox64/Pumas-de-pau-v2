import { Injectable, InjectionToken, Injector, inject } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import type { UserDto } from '@pumas/shared-contracts';
import { InstallationService } from '../pwa/installation.service';
import {
  CLOSE_DISPLAYED_NOTIFICATIONS,
  closeQuietly,
} from './displayed-notifications';
import {
  isManuallyDisabled,
  markAutoPromptOffered,
  wasAutoPromptOffered,
} from './push-device-markers';
import type { RegisterOptions } from './push.service';

/** What a successful login does about push notifications on this device. */
export type LoginPushAction = 'none' | 'register' | 'prompt';

export interface LoginPushContext {
  pushAvailable: boolean;
  permission: NotificationPermission;
  manuallyDisabled: boolean;
  autoPromptOffered: boolean;
}

/**
 * Login decision (DF-008), rules in order: unavailable → none; denied → none;
 * manuallyDisabled → none; granted → register; default && !autoPromptOffered
 * → prompt; otherwise none.
 */
export function decideLoginPushAction(
  context: LoginPushContext,
): LoginPushAction {
  if (!context.pushAvailable) return 'none';
  if (context.permission === 'denied') return 'none';
  if (context.manuallyDisabled) return 'none';
  if (context.permission === 'granted') return 'register';
  return context.autoPromptOffered ? 'none' : 'prompt';
}

/**
 * What the trigger needs from the lazy chunk
 * (`shared/push-prompts/push-auto-enable.ts`).
 */
export interface PushAutoEnableChunk {
  registerSilently(
    injector: Injector,
    options?: RegisterOptions,
  ): Promise<void>;
  /** `answer` rejects when the native prompt could not be requested. */
  handlePromptAnswer(
    injector: Injector,
    answer: Promise<NotificationPermission>,
  ): Promise<void>;
}

/**
 * Loads the chunk holding `PushService` and the snack-bars, out of the initial
 * bundle (DT-022). Provided by `app.config.ts`: `core/` does not depend on
 * `shared/`.
 */
export const LOAD_PUSH_AUTO_ENABLE = new InjectionToken<
  () => Promise<PushAutoEnableChunk>
>('Loads the push auto-enable chunk');

/**
 * Tries to enable push notifications right after a successful login, and
 * registers an already allowed device again at each app startup (DF-008).
 * Eager and light: imports neither `PushService` nor Material; everything that
 * follows the native prompt lives in the lazy chunk.
 */
@Injectable({ providedIn: 'root' })
export class PushLoginTrigger {
  // Optional: the login page must render even without a service worker
  // provider (tests); push is then unavailable.
  private readonly swPush = inject(SwPush, { optional: true });
  private readonly installation = inject(InstallationService);
  private readonly injector = inject(Injector);
  // Optional too (tests): without the chunk loader, no push action.
  private readonly loadChunk = inject(LOAD_PUSH_AUTO_ENABLE, {
    optional: true,
  });
  private readonly closeDisplayedNotifications = inject(
    CLOSE_DISPLAYED_NOTIFICATIONS,
  );

  /**
   * Never throws, never awaited. pushAvailable = SwPush.isEnabled &&
   * Notification and PushManager defined && !(iOS && !installed). 'prompt':
   * markAutoPromptOffered(), then Notification.requestPermission()
   * synchronously (a non-promise result ends the attempt silently; a throw
   * is handed over as a rejected answer), then the chunk's
   * handlePromptAnswer. 'register': the chunk's
   * registerSilently. No chunk loader provided: no push action. Then closes
   * the notifications still displayed (best effort): those of a previous
   * account whose session expired while the app was closed would otherwise
   * stay answerable on its behalf (DT-065).
   */
  onLoginSucceeded(): void {
    this.decidePush();
    closeQuietly(this.closeDisplayedNotifications);
  }

  /**
   * App startup, once the session is hydrated (`main.ts`; `null` without a
   * session). The server may have dropped this device since the last login
   * (404/410 of the push service, eviction): same decision as a login, but
   * only its silent registration applies. The native prompt stays reserved for
   * the login, and a failure keeps the subscription the browser already holds.
   * Never throws, never awaited.
   */
  onSessionHydrated(user: UserDto | null): void {
    const loadChunk = this.loadChunk;
    if (!user || !loadChunk) return;
    try {
      if (this.currentAction() !== 'register') return;
      this.runChunk(loadChunk, (chunk) =>
        chunk.registerSilently(this.injector, { keepExisting: true }),
      );
    } catch {
      // The startup goes on whatever happens here.
    }
  }

  private currentAction(): LoginPushAction {
    const pushAvailable = this.isPushAvailable();
    return decideLoginPushAction({
      pushAvailable,
      // Only read when the API exists (row 1 wins otherwise).
      permission: pushAvailable ? Notification.permission : 'default',
      manuallyDisabled: isManuallyDisabled(),
      autoPromptOffered: wasAutoPromptOffered(),
    });
  }

  private decidePush(): void {
    const loadChunk = this.loadChunk;
    if (!loadChunk) return;
    try {
      const action = this.currentAction();
      if (action === 'register') {
        this.runChunk(loadChunk, (chunk) =>
          chunk.registerSilently(this.injector),
        );
      } else if (action === 'prompt') {
        this.prompt(loadChunk);
      }
    } catch {
      // The login goes on whatever happens here.
    }
  }

  private isPushAvailable(): boolean {
    if (
      this.installation.plateforme() === 'ios' &&
      !this.installation.estInstallee()
    ) {
      return false;
    }
    return (
      this.swPush?.isEnabled === true &&
      typeof Notification !== 'undefined' &&
      typeof PushManager !== 'undefined'
    );
  }

  /**
   * The marker is set first: the prompt is offered at most once per device,
   * even if the browser refuses to open it. The request leaves synchronously,
   * before any chunk loading, to stay within the transient user-activation
   * window that follows the login click if the response came back fast
   * enough; otherwise the browser does not open it and the fallback applies.
   */
  private prompt(loadChunk: () => Promise<PushAutoEnableChunk>): void {
    markAutoPromptOffered();
    let request: unknown;
    try {
      request = Notification.requestPermission();
    } catch (cause) {
      // Handed over as a rejected answer: the chunk offers the fallback.
      request = Promise.reject(cause);
    }
    // Old Safari only exposes the callback form and returns undefined.
    if (!isThenable(request)) return;
    const answer = Promise.resolve(request) as Promise<NotificationPermission>;
    answer.catch(() => undefined);
    this.runChunk(loadChunk, (chunk) =>
      chunk.handlePromptAnswer(this.injector, answer),
    );
  }

  private runChunk(
    loadChunk: () => Promise<PushAutoEnableChunk>,
    action: (chunk: PushAutoEnableChunk) => Promise<void>,
  ) {
    // A chunk that cannot load, or a failure inside it, stays silent.
    loadChunk()
      .then(action)
      .catch(() => undefined);
  }
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as PromiseLike<unknown>).then === 'function'
  );
}
