import { D1_MAX_BOUND_PARAMETERS } from './subscriptions';
import type { PushNotification } from './transport';

/**
 * D1 repository of the push outbox (raw SQL, DT-004; spec 2026-10-11, DT-043).
 * One row = one pending delivery to one device. Timestamps are ISO 8601 UTC
 * with milliseconds (`toISOString()`), lexicographically comparable with the
 * `strftime` defaults of the schema. SQL strings are reproduced verbatim by
 * the fake D1 (`testing/fake-bindings.ts`): change both together. The outbox
 * reads and deletes `push_subscriptions` rows directly (enqueue `INSERT …
 * SELECT`, claim join, `gone` purge) because these must be single D1
 * statements: a change to the subscriptions schema must be mirrored here.
 */

/** Deliveries per drain: 40 external fetches, under the free tier's 50
 * subrequests per invocation with margin for D1. The only knob to lower if
 * the 10 ms CPU budget of a Cron invocation overflows. */
export const OUTBOX_BATCH_SIZE = 40;

/** A claim older than this belongs to a dead invocation: reclaimable. */
export const CLAIM_TIMEOUT_MS = 2 * 60_000;

/** Transient failure backoff: RETRY_BASE_MS × RETRY_FACTOR^(attempts - 1),
 * `attempts` counting the attempt just made. */
export const RETRY_BASE_MS = 60_000;
export const RETRY_FACTOR = 4;

/** Horizon of a row: no retry beyond, purge by the Cron. Covers an outage of
 * the push service, not an unreachable device (the push TTL does). */
export const OUTBOX_MAX_AGE_MS = 24 * 60 * 60_000;

/** Number of attempts the backoff fits in the horizon (at 0, 1, 5, 21, 85,
 * 341 and 1365 min). It also bounds the resends of a batch interrupted before
 * its settle: each claim counts as an attempt. */
export const OUTBOX_MAX_ATTEMPTS = 7;

export interface ClaimedDelivery {
  id: number;
  endpoint: string;
  user_id: string;
  payload: string;
  /** Attempts made, the current one included (≥ 1): each claim counts. */
  attempts: number;
  created_at: string;
  p256dh: string;
  auth: string;
  /** Current owner of the endpoint (differs from `user_id` after a
   * reassignment: never deliver). */
  current_user_id: string;
}

export interface Settlement {
  /** Delivered, permanently failed, abandoned or dropped: deleted. */
  readonly done: readonly number[];
  /** 404/410: subscription deleted, rows follow by cascade. */
  readonly goneEndpoints: readonly string[];
  /** Transient failures rescheduled. */
  readonly retries: readonly { id: number; nextAttemptAt: string }[];
}

const placeholders = (n: number): string => Array(n).fill('?').join(', ');

/**
 * One row per device of `userIds`, due immediately, inserted straight from
 * the subscriptions table (a subscription deleted meanwhile cannot break the
 * FK). `userIds` are deduplicated first. Timestamps come from the Worker clock, like every comparison. Returns
 * the number of rows created.
 */
export async function enqueueDeliveries(
  db: D1Database,
  userIds: readonly string[],
  notification: PushNotification,
  now: Date,
): Promise<number> {
  if (userIds.length === 0) return 0;
  const uniqueUserIds = [...new Set(userIds)];
  const payload = JSON.stringify(notification);
  const nowIso = now.toISOString();
  // 3 bound parameters besides the ids: payload and the two timestamps.
  const chunkSize = D1_MAX_BOUND_PARAMETERS - 3;
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < uniqueUserIds.length; i += chunkSize) {
    const chunk = uniqueUserIds.slice(i, i + chunkSize);
    statements.push(
      db
        .prepare(
          `INSERT INTO push_outbox (endpoint, user_id, payload, next_attempt_at, created_at)
           SELECT endpoint, user_id, ?, ?, ? FROM push_subscriptions
           WHERE user_id IN (${placeholders(chunk.length)})`,
        )
        .bind(payload, nowIso, nowIso, ...chunk),
    );
  }
  const results = await db.batch(statements);
  return results.reduce((sum, r) => sum + (r.meta?.changes ?? 0), 0);
}

/**
 * One row per device of each recipient, with that recipient's own content, in
 * ONE `INSERT … SELECT` whatever the number of recipients and contents: the
 * items travel as a single JSON parameter joined to the subscriptions table.
 * Returns the number of rows created.
 */
export async function enqueuePersonalDeliveries(
  db: D1Database,
  items: readonly { userId: string; notification: PushNotification }[],
  now: Date,
): Promise<number> {
  if (items.length === 0) return 0;
  const nowIso = now.toISOString();
  const json = JSON.stringify(
    items.map(({ userId, notification }) => ({
      userId,
      payload: JSON.stringify(notification),
    })),
  );
  const result = await db
    .prepare(
      `INSERT INTO push_outbox (endpoint, user_id, payload, next_attempt_at, created_at)
       SELECT s.endpoint, s.user_id, j.payload, ?, ?
       FROM (
         SELECT json_extract(value, '$.userId') AS user_id,
                json_extract(value, '$.payload') AS payload
         FROM json_each(?)
       ) j JOIN push_subscriptions s ON s.user_id = j.user_id`,
    )
    .bind(nowIso, nowIso, json)
    .run();
  return result.meta?.changes ?? 0;
}

/**
 * Atomically claims up to `limit` due rows (earliest due first, served by
 * `idx_push_outbox_due`) and counts the claim as an attempt, then joins them
 * to their subscription keys. Two concurrent drains never claim the same row: D1 runs
 * each statement atomically. A row whose subscription vanished is already
 * gone (cascade) and simply absent from the join. Invariant: the `IN (…)`
 * list of the join holds at most `OUTBOX_BATCH_SIZE` ids, far under D1's 100
 * bound parameters (`D1_MAX_BOUND_PARAMETERS`).
 */
export async function claimDue(
  db: D1Database,
  now: Date,
  limit = OUTBOX_BATCH_SIZE,
): Promise<ClaimedDelivery[]> {
  const nowIso = now.toISOString();
  const staleIso = new Date(now.getTime() - CLAIM_TIMEOUT_MS).toISOString();
  const { results: claimed } = await db
    .prepare(
      `UPDATE push_outbox SET claimed_at = ?, attempts = attempts + 1 WHERE id IN (
         SELECT id FROM push_outbox
         WHERE next_attempt_at <= ? AND (claimed_at IS NULL OR claimed_at < ?)
         ORDER BY next_attempt_at, id LIMIT ?
       ) RETURNING id`,
    )
    .bind(nowIso, nowIso, staleIso, limit)
    .all<{ id: number }>();
  if (claimed.length === 0) return [];
  const ids = claimed.map((r) => r.id);
  const { results } = await db
    .prepare(
      `SELECT o.id, o.endpoint, o.user_id, o.payload, o.attempts, o.created_at,
              s.p256dh, s.auth, s.user_id AS current_user_id
       FROM push_outbox o JOIN push_subscriptions s ON s.endpoint = o.endpoint
       WHERE o.id IN (${placeholders(ids.length)}) ORDER BY o.id`,
    )
    .bind(...ids)
    .all<ClaimedDelivery>();
  return results;
}

/** Settles a drained batch: grouped statements, one D1 batch. Every `IN (…)`
 * list is bounded by `OUTBOX_BATCH_SIZE` (one claimed batch), so it stays
 * under D1's 100 bound parameters (`D1_MAX_BOUND_PARAMETERS`). */
export async function settle(
  db: D1Database,
  { done, goneEndpoints, retries }: Settlement,
): Promise<void> {
  const statements: D1PreparedStatement[] = [];
  if (done.length > 0) {
    statements.push(
      db
        .prepare(
          `DELETE FROM push_outbox WHERE id IN (${placeholders(done.length)})`,
        )
        .bind(...done),
    );
  }
  if (goneEndpoints.length > 0) {
    statements.push(
      db
        .prepare(
          `DELETE FROM push_subscriptions WHERE endpoint IN (${placeholders(goneEndpoints.length)})`,
        )
        .bind(...goneEndpoints),
    );
  }
  const byDate = new Map<string, number[]>();
  for (const { id, nextAttemptAt } of retries) {
    byDate.set(nextAttemptAt, [...(byDate.get(nextAttemptAt) ?? []), id]);
  }
  for (const [nextAttemptAt, ids] of byDate) {
    statements.push(
      db
        .prepare(
          `UPDATE push_outbox SET claimed_at = NULL, next_attempt_at = ?
           WHERE id IN (${placeholders(ids.length)})`,
        )
        .bind(nextAttemptAt, ...ids),
    );
  }
  if (statements.length > 0) await db.batch(statements);
}

/** Safety net (Cron only): rows older than the horizon disappear. */
export async function purgeExpired(db: D1Database, now: Date): Promise<void> {
  await db
    .prepare('DELETE FROM push_outbox WHERE created_at < ?')
    .bind(new Date(now.getTime() - OUTBOX_MAX_AGE_MS).toISOString())
    .run();
}

/**
 * Date of the next attempt after a transient failure, or `null` when it
 * would fall beyond the horizon (abandon). `attempts` counts the attempt
 * being settled, itself included: after attempts 1 to 6 the delay is 1 min,
 * 4 min, 16 min, ~1 h, ~4 h 15, ~17 h; after the 7th, `null`.
 */
export function nextAttemptAt(
  row: { attempts: number; created_at: string },
  now: Date,
): string | null {
  const next =
    now.getTime() + RETRY_BASE_MS * RETRY_FACTOR ** (row.attempts - 1);
  const deadline = Date.parse(row.created_at) + OUTBOX_MAX_AGE_MS;
  return next >= deadline ? null : new Date(next).toISOString();
}
