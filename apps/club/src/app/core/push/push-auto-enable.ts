import { Injector } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, takeUntil } from 'rxjs';
import {
  openPushFallbackPrompt,
  openPushResult,
  type PushResult,
} from '../../shared/push-prompts/push-prompts';
import { AuthService } from '../auth/auth.service';
import { PushService } from './push.service';

/**
 * Lazy chunk of the login push activation (`PushLoginTrigger`, DF-008):
 * holds `PushService` and the snack-bars out of the initial bundle (DT-022).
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
  const permission = await answer;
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
 * Fallback prompt (spec §5.5): "Activer" requests the permission within its
 * click; the prompt disappears as soon as the session closes.
 */
function showFallbackPrompt(injector: Injector): void {
  const auth = injector.get(AuthService);
  if (!auth.isAuthenticated()) return;
  const ref = openPushFallbackPrompt(injector);
  toObservable(auth.isAuthenticated, { injector })
    .pipe(
      filter((authenticated) => !authenticated),
      takeUntil(ref.afterDismissed()),
    )
    .subscribe(() => ref.dismiss());
  ref.onAction().subscribe(() => {
    // Synchronous within the click: `enable()` opens the native prompt first.
    injector
      .get(PushService)
      .enable()
      .then(
        (enabled) => enabled && showResult(injector, 'enabled'),
        () => showResult(injector, 'failed'),
      );
  });
}

/** No message for a session closed in the meantime. */
function showResult(injector: Injector, result: PushResult): void {
  if (!injector.get(AuthService).isAuthenticated()) return;
  openPushResult(injector, result);
}
