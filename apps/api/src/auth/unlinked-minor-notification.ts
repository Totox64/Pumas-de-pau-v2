import { accountsUrl } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import type { PushNotification } from '../push/send';
import { notifyBoard } from './board-notification';

/**
 * Second board notification of `POST /auth/register` (DF-009): a minor
 * registered alone, so nobody links them to a parent yet.
 *
 * Same guarantees as the "new account" one (`new-account-notification.ts`):
 * fixed, anonymous content (no name, email or age, DF-008), scheduled via
 * `runInBackground`, never rejects, queued in the push outbox (DT-043). Its
 * anti-burst window has its **own** KV key, so the two notifications never
 * consume each other's window.
 */
export const UNLINKED_MINOR_NOTIFICATION: PushNotification = {
  type: 'mineur-sans-parent',
  title: 'Mineur inscrit sans parent',
  body: 'Un mineur vient de s’inscrire seul. Reliez-le à un parent depuis la page Comptes.',
  url: accountsUrl('sans-role'),
};

/** About one "unlinked minor" notification per 10 min window (approximate). */
export const UNLINKED_MINOR_MIN_INTERVAL_MS = 10 * 60 * 1000;

/** Single KV key (not tied to an account): timestamp of the last send. */
export const UNLINKED_MINOR_LAST_SENT_KEY =
  'push-mineur-sans-parent:dernier-envoi';

/** Resolves the `bureau-admin`s, applies the window, pushes. Never rejects. */
export function notifyBoardOfUnlinkedMinor(env: Bindings): Promise<void> {
  return notifyBoard(env, {
    notification: UNLINKED_MINOR_NOTIFICATION,
    lastSentKey: UNLINKED_MINOR_LAST_SENT_KEY,
    minIntervalMs: UNLINKED_MINOR_MIN_INTERVAL_MS,
    logTag: 'push-mineur-sans-parent',
  });
}
