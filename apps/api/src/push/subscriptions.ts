/**
 * Repository D1 des abonnements Web Push (SQL brut, DT-004). Un abonnement =
 * un navigateur/appareil ; l'`endpoint` est la clé. L'upsert réassigne un
 * endpoint existant au compte courant (navigateur partagé : le dernier
 * connecté qui active gagne l'appareil).
 */
export interface PushSubscriptionRow {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export async function upsertSubscription(
  db: D1Database,
  sub: { endpoint: string; userId: string; p256dh: string; auth: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id,
       p256dh = excluded.p256dh, auth = excluded.auth`,
    )
    .bind(sub.endpoint, sub.userId, sub.p256dh, sub.auth)
    .run();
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

/** Désabonnement à l'initiative de l'utilisateur : borné à son compte. */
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

/** Purge serveur d'un abonnement mort (push service en 404/410). */
export async function deleteSubscriptionByEndpoint(
  db: D1Database,
  endpoint: string,
): Promise<void> {
  await db
    .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
    .bind(endpoint)
    .run();
}

export async function listSubscriptionsOfUsers(
  db: D1Database,
  userIds: readonly string[],
): Promise<PushSubscriptionRow[]> {
  if (userIds.length === 0) return [];
  const placeholders = userIds.map(() => '?').join(', ');
  const { results } = await db
    .prepare(
      `SELECT * FROM push_subscriptions WHERE user_id IN (${placeholders})`,
    )
    .bind(...userIds)
    .all<PushSubscriptionRow>();
  return results;
}
