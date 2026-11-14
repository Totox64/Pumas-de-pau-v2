import type { Injector } from '@angular/core';
import { Router } from '@angular/router';
import type { Observable } from 'rxjs';
import { SnackService } from '../snack-bar/snack.service';

export type PushResult = 'enabled' | 'failed';

export const PUSH_RESULT_DURATION_MS = 4000;

const RESULT_MESSAGES: Record<PushResult, string> = {
  enabled: 'Notifications activées sur cet appareil.',
  failed: "Les notifications n'ont pas pu être activées sur cet appareil.",
};

/**
 * Opens the fallback prompt, without duration, when the browser can only ask
 * for the permission from a user gesture. The observable emits synchronously
 * inside the "Activer" click, so the caller can request the permission within
 * the user gesture; it completes once the snack-bar has finished closing.
 * Aborting `closeOn` closes it.
 */
export function openPushFallbackPrompt(
  injector: Injector,
  closeOn?: AbortSignal,
): Observable<void> {
  return injector.get(SnackService).show({
    kind: 'question',
    icon: 'notifications',
    message: 'Activer les notifications sur cet appareil ?',
    action: 'Activer',
    closable: true,
    closeOn,
  });
}

/**
 * Opens the success or failure message, dismissed after a few seconds;
 * "Gérer" opens /notifications. Aborting `closeOn` closes it.
 */
export function openPushResult(
  injector: Injector,
  result: PushResult,
  closeOn?: AbortSignal,
): Observable<void> {
  const closed = injector.get(SnackService).show({
    kind: result === 'enabled' ? 'success' : 'error',
    message: RESULT_MESSAGES[result],
    action: 'Gérer',
    duration: PUSH_RESULT_DURATION_MS,
    closeOn,
  });
  closed.subscribe(() => {
    void injector.get(Router).navigateByUrl('/notifications');
  });
  return closed;
}
