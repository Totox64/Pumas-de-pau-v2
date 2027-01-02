import { buildPushPayload } from '@block65/webcrypto-web-push';
import { isValidPushEndpoint } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import {
  deleteSubscriptionByEndpoint,
  type PushSubscriptionRow,
} from './subscriptions';

/**
 * Push transport: one attempt towards one device. Encrypts end to end
 * (RFC 8291), signs with VAPID, posts to the push service and reports an
 * outcome instead of handling it: the outbox (`send.ts`) retries or drops,
 * the self-test (`routes/push.ts`) fires and forgets. Never rejects.
 * Rule for emitters (DF-008): never any identifying data of a minor in
 * `title`/`body`.
 */
export interface PushNotification {
  readonly type: string;
  readonly title: string;
  readonly body: string;
  readonly url?: string;
  /** At most two buttons; each one posts to `url` without opening the app. */
  readonly actions?: readonly PushAction[];
}

export interface PushAction {
  readonly action: string;
  readonly title: string;
  readonly url: string;
}

/**
 * - `delivered`: accepted by the push service (2xx).
 * - `gone`: subscription expired or revoked (404/410): purge it.
 * - `permanent`: will never succeed (3xx refused, 4xx other than 429,
 *   endpoint outside the allow list, encryption failure): drop.
 * - `transient`: worth retrying later (429, 5xx, network error, timeout).
 */
export type DeliveryOutcome = 'delivered' | 'gone' | 'permanent' | 'transient';

export type DeliveryTarget = Pick<
  PushSubscriptionRow,
  'endpoint' | 'p256dh' | 'auth'
>;

/** Upper bound of one push service call; a drain stays far below the
 * outbox claim timeout (spec §3.2). */
export const PUSH_FETCH_TIMEOUT_MS = 10_000;

const ICON = '/icons/icon-192x192.png';

/** Android status bar icon: white silhouette on a transparent background
 * (only the opacity is read), otherwise Chrome shows a generic bell. */
const BADGE = '/icons/badge-96x96.png';

/**
 * How long (seconds) the push service keeps a message for an unreachable
 * device: a phone switched off or offline gets the last seven days on its
 * return. Explicit, because the library defaults to 60 s. Unrelated to the
 * outbox retry horizon (`OUTBOX_MAX_AGE_MS`), which only covers an outage of
 * the push service itself.
 */
const TTL_SECONDS = 7 * 24 * 60 * 60;

/**
 * Sent with every message: without it the push service assumes `normal`, and
 * Android holds the message of a sleeping phone or a rarely used app until the
 * app is opened.
 */
const URGENCY = 'high';

/** Origin of the push service only (never the path, a pseudo-identifier of
 * the device, DT-006): safe to log. */
export function pushServiceOrigin(endpoint: string): string {
  try {
    return new URL(endpoint).origin;
  } catch {
    return '(endpoint invalide)';
  }
}

/** Error reduced to its name and message, full endpoint masked (a fetch
 * error may embed the URL). */
function errorWithoutEndpoint(cause: unknown, endpoint: string): string {
  const text =
    cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
  return text.split(endpoint).join(pushServiceOrigin(endpoint));
}

/** ngsw payload: display and click handled by ngsw-worker.js. Buttons are
 * `sendRequest` actions; the body click keeps navigating to `url`. */
function ngswPayload(notification: PushNotification): string {
  const actions = notification.actions ?? [];
  const onActionClick = {
    ...(notification.url
      ? {
          default: {
            operation: 'navigateLastFocusedOrOpen',
            url: notification.url,
          },
        }
      : {}),
    ...Object.fromEntries(
      actions.map(({ action, url }) => [
        action,
        { operation: 'sendRequest', url },
      ]),
    ),
  };
  return JSON.stringify({
    notification: {
      title: notification.title,
      body: notification.body,
      icon: ICON,
      badge: BADGE,
      ...(actions.length > 0
        ? { actions: actions.map(({ action, title }) => ({ action, title })) }
        : {}),
      data: {
        type: notification.type,
        ...(Object.keys(onActionClick).length > 0 ? { onActionClick } : {}),
      },
    },
  });
}

function outcomeOf(status: number, endpoint: string): DeliveryOutcome {
  if (status >= 200 && status < 300) return 'delivered';
  if (status === 404 || status === 410) return 'gone';
  const origin = pushServiceOrigin(endpoint);
  if (status >= 300 && status < 400) {
    // Never follow a redirect (anti-SSRF): only the validated host is contacted.
    console.error(`push: redirection refusée (${status}) pour ${origin}`);
    return 'permanent';
  }
  if (status === 429 || status >= 500) {
    console.error(
      `push: envoi refusé (${status}) pour ${origin}, échec transitoire`,
    );
    return 'transient';
  }
  console.error(`push: envoi refusé (${status}) pour ${origin}`);
  return 'permanent';
}

/** One attempt towards one device. Never rejects. */
export async function deliver(
  env: Bindings,
  target: DeliveryTarget,
  notification: PushNotification,
): Promise<DeliveryOutcome> {
  // Second anti-SSRF guard: only validated PUTs write to D1, but a future
  // writer bypassing the validation must not get anything out.
  if (!isValidPushEndpoint(target.endpoint)) {
    console.error(
      `push: endpoint hors liste blanche ignoré (${pushServiceOrigin(target.endpoint)})`,
    );
    return 'permanent';
  }
  let request: Awaited<ReturnType<typeof buildPushPayload>>;
  try {
    request = await buildPushPayload(
      {
        data: ngswPayload(notification),
        options: { ttl: TTL_SECONDS, urgency: URGENCY },
      },
      {
        endpoint: target.endpoint,
        expirationTime: null,
        keys: { p256dh: target.p256dh, auth: target.auth },
      },
      {
        subject: env.VAPID_SUBJECT,
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
      },
    );
  } catch (cause) {
    // Bad keys never heal by retrying.
    console.error(
      `push: chiffrement impossible pour ${pushServiceOrigin(target.endpoint)}`,
      errorWithoutEndpoint(cause, target.endpoint),
    );
    return 'permanent';
  }
  try {
    const response = await fetch(target.endpoint, {
      ...request,
      redirect: 'manual',
      signal: AbortSignal.timeout(PUSH_FETCH_TIMEOUT_MS),
    });
    return outcomeOf(response.status, target.endpoint);
  } catch (cause) {
    console.error(
      `push: envoi impossible vers ${pushServiceOrigin(target.endpoint)}`,
      errorWithoutEndpoint(cause, target.endpoint),
    );
    return 'transient';
  }
}

/**
 * Direct send to already resolved subscriptions, outside the outbox: the
 * self-test (`POST /push/test`, one device, immediate feedback). Purges a
 * dead subscription, ignores every other failure (logged by `deliver`).
 */
export async function sendToSubscriptions(
  env: Bindings,
  subscriptions: readonly PushSubscriptionRow[],
  notification: PushNotification,
): Promise<void> {
  await Promise.allSettled(
    subscriptions.map(async (subscription) => {
      const outcome = await deliver(env, subscription, notification);
      if (outcome === 'gone') {
        try {
          await deleteSubscriptionByEndpoint(env.DB, subscription.endpoint);
        } catch {
          console.error(
            `push: purge de l’abonnement impossible (${pushServiceOrigin(subscription.endpoint)})`,
          );
        }
      }
    }),
  );
}
