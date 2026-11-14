import type { Role } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { sendPush, type PushNotification } from '../push/send';
import { reserveKvSlot } from '../push/kv-window';
import { UserRepository } from './users';

export interface BoardNotificationConfig {
  /** Fixed, anonymous content: never any field of an account. */
  readonly notification: PushNotification;
  /** Single KV key (not tied to an account): timestamp of the last send. */
  readonly lastSentKey: string;
  /** Anti-burst window, approximate (see {@link notifyBoard}). */
  readonly minIntervalMs: number;
  /** Prefix of the log messages. */
  readonly logTag: string;
}

const RECIPIENT_ROLE: Role = 'bureau-admin';

/**
 * Resolves the `bureau-admin`s, applies the anti-burst KV window, queues the
 * push. Never rejects (it runs inside `waitUntil`, where an unhandled
 * exception has nowhere to land).
 *
 * The recipients are resolved **before** the window: with no `bureau-admin`,
 * nothing is consumed. The window is approximate: KV read then write are not
 * atomic and KV is eventually consistent, so two near-simultaneous calls may
 * produce two pushes, which is accepted.
 */
export async function notifyBoard(
  env: Bindings,
  config: BoardNotificationConfig,
): Promise<void> {
  let recipients: string[];
  try {
    recipients = await new UserRepository(env.DB).idsWithRole(RECIPIENT_ROLE);
  } catch (cause) {
    console.error(`${config.logTag}: destinataires illisibles`, cause);
    return;
  }
  if (recipients.length === 0) return;

  const allowed = await reserveKvSlot(
    env.CACHE,
    config.lastSentKey,
    config.minIntervalMs,
    config.logTag,
  );
  if (!allowed) return;

  try {
    await sendPush(env, recipients, config.notification);
  } catch (cause) {
    // `sendPush` never rejects by contract; belt and braces so a rejected
    // promise never escapes into `waitUntil`.
    console.error(`${config.logTag}: envoi en échec`, cause);
  }
}
