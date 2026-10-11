/**
 * D1 repository of the Web Push subscriptions (raw SQL, DT-004). One
 * subscription = one browser/device, keyed by `endpoint`. The upsert
 * reassigns a known endpoint to the current account (shared browser: the last
 * signed-in user who enables wins the device) and caps each account at
 * {@link MAX_SUBSCRIPTIONS_PER_ACCOUNT} devices.
 */

/** Subscriptions cap per account: beyond it, the oldest is evicted. */
export const MAX_SUBSCRIPTIONS_PER_ACCOUNT = 10;

/** Maximum bound parameters per D1 query (platform limit). */
export const D1_MAX_BOUND_PARAMETERS = 100;
export interface PushSubscriptionRow {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

/**
 * Registers (or reassigns) a subscription. An endpoint **new for this
 * account** (creation or reassignment from another account) first evicts the
 * account's oldest subscriptions beyond the cap (deletion bounded to this
 * account); reassignment resets `created_at` (the device is new for this
 * account). Evictions + upsert in a single `batch` (D1 transaction). The
 * count is read outside the `batch`: two concurrent PUTs of new endpoints for
 * the same account may exceed the cap by one device, absorbed by the next PUT
 * (soft anti-abuse bound, not a security control).
 */
export async function upsertSubscription(
  db: D1Database,
  sub: { endpoint: string; userId: string; p256dh: string; auth: string },
): Promise<void> {
  const existing = await getSubscription(db, sub.endpoint);
  const evictions: D1PreparedStatement[] = [];
  if (existing?.user_id !== sub.userId) {
    const { results } = await db
      .prepare(
        `SELECT endpoint FROM push_subscriptions WHERE user_id = ?
         ORDER BY created_at ASC`,
      )
      .bind(sub.userId)
      .all<{ endpoint: string }>();
    const excess = results.length - (MAX_SUBSCRIPTIONS_PER_ACCOUNT - 1);
    for (const { endpoint } of results.slice(0, Math.max(0, excess))) {
      // Bounded to the account: an endpoint reassigned to another account
      // between the read and the batch (concurrent PUT) is never deleted.
      evictions.push(
        db
          .prepare(
            'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?',
          )
          .bind(endpoint, sub.userId),
      );
    }
  }
  const upsert = db
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET
       created_at = CASE WHEN push_subscriptions.user_id = excluded.user_id
         THEN push_subscriptions.created_at ELSE excluded.created_at END,
       user_id = excluded.user_id, p256dh = excluded.p256dh,
       auth = excluded.auth`,
    )
    .bind(sub.endpoint, sub.userId, sub.p256dh, sub.auth);
  await db.batch([...evictions, upsert]);
}

export async function getSubscription(
  db: D1Database,
  endpoint: string,
): Promise<PushSubscriptionRow | null> {
  return db
    .prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?')
    .bind(endpoint)
    .first<PushSubscriptionRow>();
}

/** User-initiated unsubscription: bounded to their account. */
export async function deleteSubscriptionOfUser(
  db: D1Database,
  endpoint: string,
  userId: string,
): Promise<void> {
  await db
    .prepare(
      'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?',
    )
    .bind(endpoint, userId)
    .run();
}

/** Server-side purge of a dead subscription (push service 404/410). */
export async function deleteSubscriptionByEndpoint(
  db: D1Database,
  endpoint: string,
): Promise<void> {
  await db
    .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
    .bind(endpoint)
    .run();
}

/** Subscriptions of `userIds`, read in chunks of {@link D1_MAX_BOUND_PARAMETERS}. */
export async function listSubscriptionsOfUsers(
  db: D1Database,
  userIds: readonly string[],
): Promise<PushSubscriptionRow[]> {
  const rows: PushSubscriptionRow[] = [];
  for (let i = 0; i < userIds.length; i += D1_MAX_BOUND_PARAMETERS) {
    const chunk = userIds.slice(i, i + D1_MAX_BOUND_PARAMETERS);
    const placeholders = chunk.map(() => '?').join(', ');
    const { results } = await db
      .prepare(
        `SELECT * FROM push_subscriptions WHERE user_id IN (${placeholders})`,
      )
      .bind(...chunk)
      .all<PushSubscriptionRow>();
    rows.push(...results);
  }
  return rows;
}
