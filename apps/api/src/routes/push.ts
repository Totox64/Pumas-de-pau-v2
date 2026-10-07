import { Hono, type Context } from 'hono';
import {
  PUSH_ERROR_CODES,
  PUSH_TEST_MIN_INTERVAL_MS,
  isValidPushSubscription,
  isPushEndpointRequest,
  type PushPublicKeyResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { runInBackground } from '../http/background-task';
import { requireAuth } from '../middleware/auth';
import { envoyerAuxAbonnements, type NotificationPush } from '../push/envoyer';
import { reserveKvSlot } from '../push/kv-window';
import {
  deleteSubscriptionOfUser,
  getSubscription,
  upsertSubscription,
} from '../push/subscriptions';

/**
 * Push notification foundation (spec 2026-09-25, §4). Everything behind
 * `requireAuth`: the subscription is a setting of the signed-in account,
 * bound to its own devices. The PUT reassigns an already known endpoint
 * (shared browser).
 */
export const pushRoute = new Hono<AppEnv>();

/** Self-test content (mockup screen 05). Nothing identifying (DF). */
const TEST_NOTIFICATION: NotificationPush = {
  type: 'test',
  titre: 'Notifications activées',
  corps: 'Cet appareil recevra les notifications du club.',
  url: '/notifications',
};

/**
 * Self-test limit, per account: at most one send every
 * `PUSH_TEST_MIN_INTERVAL_MS` (contract shared with the front end).
 * Timestamp of the last send in the `CACHE` KV (ephemeral state, outside
 * sessions); best effort, mechanism in `reserveKvSlot`.
 */
const lastTestKey = (userId: string) => `push-test:${userId}`;
const rateLimitRefusal = (c: Context<AppEnv>) =>
  error(
    c,
    429,
    PUSH_ERROR_CODES.TEST_RATE_LIMITED,
    'Patientez quelques secondes avant un nouvel essai.',
  );

pushRoute.get('/push/cle-publique', requireAuth, (c) => {
  const body: PushPublicKeyResponse = { publicKey: c.env.VAPID_PUBLIC_KEY };
  return c.json(body);
});

pushRoute.put('/push/abonnement', requireAuth, async (c) => {
  const body = await readJson(c);
  if (!isValidPushSubscription(body)) {
    return error(
      c,
      400,
      PUSH_ERROR_CODES.VALIDATION_ERROR,
      'Abonnement push invalide.',
    );
  }
  await upsertSubscription(c.env.DB, {
    endpoint: body.endpoint,
    userId: c.get('session').userId,
    p256dh: body.p256dh,
    auth: body.auth,
  });
  return c.body(null, 204);
});

pushRoute.delete('/push/abonnement', requireAuth, async (c) => {
  const body = await readJson(c);
  if (!isPushEndpointRequest(body)) {
    return error(
      c,
      400,
      PUSH_ERROR_CODES.VALIDATION_ERROR,
      'Endpoint invalide.',
    );
  }
  // Bound to the current account; idempotent (204 even if nothing to delete).
  await deleteSubscriptionOfUser(
    c.env.DB,
    body.endpoint,
    c.get('session').userId,
  );
  return c.body(null, 204);
});

pushRoute.post('/push/test', requireAuth, async (c) => {
  const body = await readJson(c);
  if (!isPushEndpointRequest(body)) {
    return error(
      c,
      400,
      PUSH_ERROR_CODES.VALIDATION_ERROR,
      'Endpoint invalide.',
    );
  }
  const subscription = await getSubscription(c.env.DB, body.endpoint);
  if (!subscription || subscription.user_id !== c.get('session').userId) {
    return error(
      c,
      404,
      PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND,
      'Abonnement inconnu pour ce compte.',
    );
  }
  // Refusal (429) also on KV failure: never a 500 nor an unthrottled send.
  const allowed = await reserveKvSlot(
    c.env.CACHE,
    lastTestKey(subscription.user_id),
    PUSH_TEST_MIN_INTERVAL_MS,
    'push-test',
  );
  if (!allowed) return rateLimitRefusal(c);
  // Best effort outside the response path (spec §5): 202 = accepted, receipt
  // is not guaranteed (the front end displays it as is, screen 03).
  runInBackground(
    c,
    envoyerAuxAbonnements(c.env, [subscription], TEST_NOTIFICATION),
  );
  return c.body(null, 202);
});
