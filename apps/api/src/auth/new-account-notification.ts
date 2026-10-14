import { accountsUrl, type Role } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { sendPush } from '../push/send';
import type { PushNotification } from '../push/transport';
import { reserveKvSlot } from '../push/kv-window';
import { UserRepository } from './users';

/**
 * First business emitter of the push foundation (DF-009): on each
 * registration, tell the `bureau-admin`s that an account is waiting for its
 * roles.
 *
 * - **Fixed, anonymous** content: no field of the new account enters the
 *   payload (DF-008, never any identifying data of a minor — upheld by
 *   construction), nor the KV key, nor the logs.
 * - Scheduled via `runInBackground` (`http/background-task.ts`) by
 *   `routes/auth.ts`: **never rejects** (an unhandled exception inside
 *   `waitUntil` has nowhere to land), queued in the push outbox (DT-043):
 *   transient failures are retried, the emitter still never rejects.
 * - Anti-burst window: `register` is public, a burst of registrations must
 *   not become a burst of pushes. About one send per
 *   {@link NEW_ACCOUNT_MIN_INTERVAL_MS}, timestamped in the `CACHE` KV (same
 *   mechanism as the self-test in `routes/push.ts`, `reserveKvSlot`).
 *   Approximate window: KV read then write are not atomic, KV is eventually
 *   consistent (~60 s between points of presence); two near-simultaneous
 *   registrations may therefore produce two pushes, which is accepted. The
 *   recipients are resolved **before** the window: with no `bureau-admin`,
 *   nothing is consumed.
 */
export const NEW_ACCOUNT_NOTIFICATION: PushNotification = {
  type: 'nouveau-compte',
  title: 'Nouveau compte à activer',
  body: 'Un nouveau compte attend ses rôles. Attribuez-lui ses accès depuis la page Comptes.',
  url: accountsUrl('sans-role'),
};

/** About one "new account" notification per 10 min window (approximate). */
export const NEW_ACCOUNT_MIN_INTERVAL_MS = 10 * 60 * 1000;

/** Single KV key (not tied to an account): timestamp of the last send. */
export const NEW_ACCOUNT_LAST_SENT_KEY = 'push-nouveau-compte:dernier-envoi';

const RECIPIENT_ROLE: Role = 'bureau-admin';

/** Resolves the `bureau-admin`s, applies the window, pushes. Never rejects. */
export async function notifyBoardOfNewAccount(env: Bindings): Promise<void> {
  let recipients: string[];
  try {
    recipients = await new UserRepository(env.DB).idsWithRole(RECIPIENT_ROLE);
  } catch (cause) {
    console.error('push-nouveau-compte: destinataires illisibles', cause);
    return;
  }
  if (recipients.length === 0) return;

  const allowed = await reserveKvSlot(
    env.CACHE,
    NEW_ACCOUNT_LAST_SENT_KEY,
    NEW_ACCOUNT_MIN_INTERVAL_MS,
    'push-nouveau-compte',
  );
  if (!allowed) return;

  try {
    await sendPush(env, recipients, NEW_ACCOUNT_NOTIFICATION);
  } catch (cause) {
    // `sendPush` never rejects by contract; belt and braces so a rejected
    // promise never escapes into `waitUntil`.
    console.error('push-nouveau-compte: envoi en échec', cause);
  }
}
