import { eventsUrl, type Role } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { UserRepository } from '../auth/users';
import { sendPush } from '../push/send';
import type { PushNotification } from '../push/transport';
import { reserveKvSlot } from '../push/kv-window';

/**
 * Push emitter (DF-010): a match was created (or turned into a match) by a
 * caller who does not own the officials facet, so its requirement waits for
 * an `officiel-admin`. Same posture as the new-account emitter (DF-009):
 * - **fixed, anonymous** content, link to the events list filtered on
 *   "à valider";
 * - recipients: every `officiel-admin` except the caller (an admin who left
 *   the facet empty already knows it is pending);
 * - **anti-burst window** of {@link PENDING_MATCH_MIN_INTERVAL_MS}: a coach
 *   entering ten matches in a row produces one notification. Recipients are
 *   resolved before the window: with nobody to notify, nothing is consumed;
 * - never rejects (scheduled via `runInBackground`).
 */
export const PENDING_MATCH_NOTIFICATION: PushNotification = {
  type: 'match-a-valider',
  title: 'Officiels à valider',
  body: 'Des matchs attendent la validation de leur besoin en officiels.',
  url: eventsUrl({ staffing: 'a-valider' }),
};

export const PENDING_MATCH_MIN_INTERVAL_MS = 10 * 60 * 1000;

export const PENDING_MATCH_LAST_SENT_KEY = 'push-match-a-valider:dernier-envoi';

const RECIPIENT_ROLE: Role = 'officiel-admin';

export async function notifyOfficialsAdminsOfPendingMatch(
  env: Bindings,
  excludeUserId: string,
): Promise<void> {
  let recipients: string[];
  try {
    recipients = (
      await new UserRepository(env.DB).idsWithRole(RECIPIENT_ROLE)
    ).filter((id) => id !== excludeUserId);
  } catch (cause) {
    console.error('push-match-a-valider: destinataires illisibles', cause);
    return;
  }
  if (recipients.length === 0) return;

  const allowed = await reserveKvSlot(
    env.CACHE,
    PENDING_MATCH_LAST_SENT_KEY,
    PENDING_MATCH_MIN_INTERVAL_MS,
    'push-match-a-valider',
  );
  if (!allowed) return;

  try {
    await sendPush(env, recipients, PENDING_MATCH_NOTIFICATION);
  } catch (cause) {
    console.error('push-match-a-valider: envoi en échec', cause);
  }
}
