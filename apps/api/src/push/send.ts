import type { Bindings } from '../bindings';
import {
  claimDue,
  enqueueDeliveries,
  nextAttemptAt,
  OUTBOX_MAX_ATTEMPTS,
  purgeExpired,
  settle,
  type ClaimedDelivery,
} from './outbox';
import {
  deliver,
  pushServiceOrigin,
  type PushAction,
  type PushNotification,
} from './transport';

export type { PushAction, PushNotification } from './transport';

/**
 * Push outbox orchestration (spec 2026-10-11, DT-043). Emitters call
 * `sendPush`: rows are enqueued then a first batch leaves at once; the Cron
 * (`scheduled.ts`) drains the rest every minute. Neither function ever
 * rejects (`waitUntil` and scheduled handler contracts).
 */
export interface DrainSummary {
  claimed: number;
  delivered: number;
  retried: number;
  /** Permanent failures, dead subscriptions, reassigned endpoints,
   * unreadable payloads and horizon exceeded. */
  abandoned: number;
}

export interface DrainOptions {
  /** Cron only: also purge rows older than the horizon. */
  readonly purge?: boolean;
}

/**
 * Emitters' contract: the caller resolves the `userId`s (the foundation
 * makes no scope query). One outbox row per device, inserted straight from
 * the subscriptions table, then an immediate drain in the same promise (the
 * caller is already outside the response path).
 */
export async function sendPush(
  env: Bindings,
  userIds: readonly string[],
  notification: PushNotification,
): Promise<void> {
  if (userIds.length === 0) return;
  const now = new Date();
  let enqueued: number;
  try {
    enqueued = await enqueueDeliveries(env.DB, userIds, notification, now);
  } catch (cause) {
    console.error('push-outbox: dépôt impossible', cause);
    return;
  }
  if (enqueued === 0) return;
  await drainOutbox(env);
}

function isPushAction(value: unknown): value is PushAction {
  if (typeof value !== 'object' || value === null) return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o['action'] === 'string' &&
    // Reserved for the body click: a button must never overwrite it.
    o['action'] !== 'default' &&
    typeof o['title'] === 'string' &&
    typeof o['url'] === 'string'
  );
}

function parseNotification(payload: string): PushNotification | null {
  try {
    const parsed: unknown = JSON.parse(payload);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as PushNotification).title === 'string' &&
      typeof (parsed as PushNotification).body === 'string' &&
      typeof (parsed as PushNotification).type === 'string' &&
      ((parsed as PushNotification).url === undefined ||
        typeof (parsed as PushNotification).url === 'string')
    ) {
      const actions: unknown = (parsed as PushNotification).actions;
      if (
        actions !== undefined &&
        !(
          Array.isArray(actions) &&
          actions.length <= 2 &&
          actions.every(isPushAction)
        )
      ) {
        return null;
      }
      return parsed as PushNotification;
    }
    return null;
  } catch {
    return null;
  }
}

/** Drains one batch: claim, deliver in parallel, settle. One call = at most
 * `OUTBOX_BATCH_SIZE` external fetches (free tier budget per invocation). */
export async function drainOutbox(
  env: Bindings,
  options: DrainOptions = {},
): Promise<DrainSummary> {
  const now = new Date();
  const summary: DrainSummary = {
    claimed: 0,
    delivered: 0,
    retried: 0,
    abandoned: 0,
  };
  let rows: ClaimedDelivery[];
  try {
    rows = await claimDue(env.DB, now);
  } catch (cause) {
    console.error('push-outbox: réclamation impossible', cause);
    return summary;
  }
  summary.claimed = rows.length;

  const done: number[] = [];
  const goneEndpoints: string[] = [];
  const retries: { id: number; nextAttemptAt: string }[] = [];
  await Promise.all(
    rows.map(async (row) => {
      const origin = pushServiceOrigin(row.endpoint);
      if (row.current_user_id !== row.user_id) {
        // Shared browser reassigned since the enqueue: never deliver to
        // another account.
        done.push(row.id);
        summary.abandoned += 1;
        return;
      }
      if (row.attempts > OUTBOX_MAX_ATTEMPTS) {
        // Claimed too many times without ever being settled (interrupted
        // drains): stop resending.
        console.error(
          `push-outbox: abandon après ${OUTBOX_MAX_ATTEMPTS} tentatives, la dernière interrompue (${origin})`,
        );
        done.push(row.id);
        summary.abandoned += 1;
        return;
      }
      const notification = parseNotification(row.payload);
      if (notification === null) {
        console.error(
          `push-outbox: payload illisible, ligne abandonnée (${origin})`,
        );
        done.push(row.id);
        summary.abandoned += 1;
        return;
      }
      const outcome = await deliver(env, row, notification);
      switch (outcome) {
        case 'delivered':
          done.push(row.id);
          summary.delivered += 1;
          return;
        case 'gone':
          goneEndpoints.push(row.endpoint);
          // The cascade removes the row; listing it makes its fate explicit.
          done.push(row.id);
          summary.abandoned += 1;
          return;
        case 'permanent':
          done.push(row.id);
          summary.abandoned += 1;
          return;
        case 'transient': {
          const next = nextAttemptAt(row, now);
          if (next === null) {
            console.error(
              `push-outbox: abandon après ${row.attempts} tentatives (${origin})`,
            );
            done.push(row.id);
            summary.abandoned += 1;
          } else {
            retries.push({ id: row.id, nextAttemptAt: next });
            summary.retried += 1;
          }
          return;
        }
        default: {
          // Exhaustiveness: a new DeliveryOutcome must be handled above, or
          // its row would stay claimed.
          const unreachable: never = outcome;
          return unreachable;
        }
      }
    }),
  );

  try {
    await settle(env.DB, { done, goneEndpoints, retries });
  } catch (cause) {
    // Claimed rows are taken over after CLAIM_TIMEOUT_MS.
    console.error('push-outbox: solde du lot impossible', cause);
  }
  if (options.purge) {
    try {
      await purgeExpired(env.DB, now);
    } catch (cause) {
      console.error('push-outbox: purge impossible', cause);
    }
  }
  if (summary.claimed > 0) {
    console.log(
      `push-outbox: ${summary.claimed} réclamées, ${summary.delivered} livrées, ${summary.retried} à rejouer, ${summary.abandoned} abandonnées`,
    );
  }
  return summary;
}
