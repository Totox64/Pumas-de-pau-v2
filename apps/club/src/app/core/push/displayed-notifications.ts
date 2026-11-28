import { InjectionToken } from '@angular/core';

/**
 * Closes the notifications this page's service worker still displays: their
 * answer buttons act on behalf of the account that received them (DT-065).
 * Called on logout (`PushService`), after a login (`PushLoginTrigger`: the
 * account may have changed) and when the session hydration answers 401
 * (`AuthService`). A leaf module, kept apart from `PushService`, so that the
 * eager `AuthService` and login trigger use it without pulling the push chunk
 * into the initial bundle (DT-022).
 */
export const CLOSE_DISPLAYED_NOTIFICATIONS = new InjectionToken<
  () => Promise<void>
>('CLOSE_DISPLAYED_NOTIFICATIONS', {
  providedIn: 'root',
  factory: () => defaultCloseDisplayedNotifications,
});

async function defaultCloseDisplayedNotifications(): Promise<void> {
  const container =
    typeof navigator === 'undefined' ? undefined : navigator.serviceWorker;
  const registration = await container?.getRegistration();
  const displayed = (await registration?.getNotifications()) ?? [];
  for (const notification of displayed) notification.close();
}

/** Runs `close` best effort, from synchronous code: never throws nor rejects. */
export function closeQuietly(close: () => Promise<void>): void {
  try {
    close().catch(() => undefined);
  } catch {
    // Service worker unavailable: nothing displayed to close.
  }
}
