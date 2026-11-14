import { Injector, effect } from '@angular/core';
import type { MatSnackBarRef } from '@angular/material/snack-bar';
import { AuthService } from '../../core/auth/auth.service';
import { PushService } from '../../core/push/push.service';
import {
  openPushFallbackPrompt,
  openPushResult,
  type PushResult,
} from './push-prompts';

/**
 * Lazy chunk of the login push activation (`PushLoginTrigger`, DF-008),
 * loaded through `LOAD_PUSH_AUTO_ENABLE` (provided by `app.config.ts`): holds
 * `PushService` and the snack-bars out of the initial bundle (DT-022).
 */

/** Rows 4/5 of spec §5.3: no message, success or failure. */
export async function registerSilently(injector: Injector): Promise<void> {
  try {
    await injector.get(PushService).register();
  } catch {
    // Silent by design: /notifications shows the real state.
  }
}

/** Outcome of the native prompt opened at login (spec §5.4). */
export async function handlePromptAnswer(
  injector: Injector,
  answer: Promise<NotificationPermission>,
): Promise<void> {
  const push = injector.get(PushService);
  const permission = effectiveAnswer(await answer);
  push.refreshPermission();
  if (permission === 'granted') {
    const result = await push.register().then(
      (): PushResult => 'enabled',
      (): PushResult => 'failed',
    );
    showResult(injector, result);
  } else if (permission === 'default') {
    showFallbackPrompt(injector);
  }
}

/**
 * A browser that refuses to open the prompt outside a user gesture may answer
 * 'denied' while leaving the permission at 'default': no choice was made, so
 * the fallback prompt applies (spec §5.4).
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
 * Fallback prompt (spec §5.5): "Activer" requests the permission within its
 * click; the prompt disappears as soon as the session closes.
 */
function showFallbackPrompt(injector: Injector): void {
  if (!isSessionOpen(injector)) return;
  const ref = openPushFallbackPrompt(injector);
  dismissOnLogout(injector, ref);
  ref.onAction().subscribe(() => {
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
  dismissOnLogout(injector, openPushResult(injector, result));
}

/** Signed in, and no logout in progress. */
function isSessionOpen(injector: Injector): boolean {
  const auth = injector.get(AuthService);
  return auth.isAuthenticated() && !auth.isClosing();
}

/** Dismisses the snack-bar as soon as the session closes. */
function dismissOnLogout(injector: Injector, ref: MatSnackBarRef<unknown>) {
  const auth = injector.get(AuthService);
  const logoutWatcher = effect(
    () => {
      if (!auth.isAuthenticated()) ref.dismiss();
    },
    { injector, manualCleanup: true },
  );
  ref.afterDismissed().subscribe(() => logoutWatcher.destroy());
}
