import type { Bindings } from '../bindings';
import {
  listSubscriptionsOfUsers,
  type PushSubscriptionRow,
} from './subscriptions';
import { sendToSubscriptions, type PushNotification } from './transport';

/**
 * Emitters' contract: the caller resolves the `userId`s (the foundation
 * makes no scope query), the foundation reaches their devices. Scheduled
 * outside the response path (`runInBackground`): never rejects.
 */
export async function sendPush(
  env: Bindings,
  userIds: readonly string[],
  notification: PushNotification,
): Promise<void> {
  if (userIds.length === 0) return;
  let subscriptions: PushSubscriptionRow[];
  try {
    subscriptions = await listSubscriptionsOfUsers(env.DB, userIds);
  } catch (cause) {
    console.error('push: lecture des abonnements impossible', cause);
    return;
  }
  await sendToSubscriptions(env, subscriptions, notification);
}
