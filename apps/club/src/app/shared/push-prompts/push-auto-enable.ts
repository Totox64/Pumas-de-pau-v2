import { Injector, effect } from '@angular/core';
import type { Observable } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { isManuallyDisabled } from '../../core/push/push-device-markers';
import {
  PushService,
  type RegisterOptions,
} from '../../core/push/push.service';
import {
  openPushFallbackPrompt,
  openPushResult,
  type PushResult,
} from './push-prompts';

/**
 * Lazy chunk of the login and startup push activation (`PushLoginTrigger`,
 * DF-008), loaded through `LOAD_PUSH_AUTO_ENABLE` (provided by `app.config.ts`): holds
 * `PushService` and the snack-bars out of the initial bundle (DT-022). No
 * activation starts once the session is closing or closed: a registration
 * must not follow the logout unsubscription.
 */

/** Permission already granted (DF-008): no message, success or failure. */
export async function registerSilently(
  injector: Injector,
  options: RegisterOptions = {},
): Promise<void> {
  // The device may have been disabled by hand while this chunk was loading.
  if (!isSessionOpen(injector) || isManuallyDisabled()) return;
  try {
    await injector.get(PushService).register(options);
  } catch {
    // Silent by design: /notifications shows the real state.
  }
}

/**
 * Outcome of the native prompt opened at login (DF-008): a "yes" registers
 * then confirms, a choice left open offers the fallback, a "no" does nothing.
 * A rejected answer (prompt that could not open) counts as a refusal of the
 * browser: the fallback applies while the permission stays 'default'.
 */
export async function handlePromptAnswer(
  injector: Injector,
  answer: Promise<NotificationPermission>,
): Promise<void> {
  const push = injector.get(PushService);
  const permission = effectiveAnswer(
    await answer.catch((): NotificationPermission => 'denied'),
  );
  push.refreshPermission();
  if (permission === 'granted') {
    if (!isSessionOpen(injector)) return;
    // A cancelled activation (deactivation or logout meanwhile) resolves
    // false: no message.
    const result = await push.register().then(
      (registered): PushResult | null => (registered ? 'enabled' : null),
      (): PushResult => 'failed',
    );
    if (result) showResult(injector, result);
  } else if (permission === 'default') {
    showFallbackPrompt(injector);
  }
}

/**
 * A browser that refuses to open the prompt outside a user gesture may answer
 * 'denied' while leaving the permission at 'default': no choice was made, so
 * the fallback prompt applies.
 */
function effectiveAnswer(
  answer: NotificationPermission,
): NotificationPermission {
  return answer === 'denied' &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'default'
    ? 'default'
    : answer;
}

/**
 * Fallback prompt (DF-008): "Activer" requests the permission within its
 * click; the prompt disappears as soon as the session closes.
 */
function showFallbackPrompt(injector: Injector): void {
  if (!isSessionOpen(injector)) return;
  const prompt = openUntilLogout(injector, (closeOn) =>
    openPushFallbackPrompt(injector, closeOn),
  );
  prompt.subscribe(() => {
    if (!isSessionOpen(injector)) return;
    // Synchronous within the click: `enable()` opens the native prompt first.
    injector
      .get(PushService)
      .enable()
      .then(
        (enabled) => {
          if (enabled) showResult(injector, 'enabled');
        },
        () => showResult(injector, 'failed'),
      );
  });
}

/** No message for a session closed or closing in the meantime. */
function showResult(injector: Injector, result: PushResult): void {
  if (!isSessionOpen(injector)) return;
  openUntilLogout(injector, (closeOn) =>
    openPushResult(injector, result, closeOn),
  );
}

/** Signed in, and no logout in progress. */
function isSessionOpen(injector: Injector): boolean {
  const auth = injector.get(AuthService);
  return auth.isAuthenticated() && !auth.isClosing();
}

/**
 * Opens a snack-bar that closes as soon as the session closes: `open` receives
 * the `closeOn` signal, aborted at logout. That closes this very message only:
 * a message shown meanwhile (the logout may itself open one) stays. The
 * watcher stops once the snack-bar has finished closing (whatever the reason,
 * replacement included) or once the signal is aborted.
 */
function openUntilLogout(
  injector: Injector,
  open: (closeOn: AbortSignal) => Observable<void>,
): Observable<void> {
  const auth = injector.get(AuthService);
  const controller = new AbortController();
  const logoutWatcher = effect(
    () => {
      if (!auth.isAuthenticated()) controller.abort();
    },
    { injector, manualCleanup: true },
  );
  controller.signal.addEventListener('abort', () => logoutWatcher.destroy(), {
    once: true,
  });
  const snack = open(controller.signal);
  snack.subscribe({ complete: () => logoutWatcher.destroy() });
  return snack;
}
