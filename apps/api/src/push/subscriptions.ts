/**
 * Repository D1 des abonnements Web Push (SQL brut, DT-004). Un abonnement =
 * un navigateur/appareil ; l'`endpoint` est la clé. L'upsert réassigne un
 * endpoint existant au compte courant (navigateur partagé : le dernier
 * connecté qui active gagne l'appareil) et plafonne chaque compte à
 * {@link MAX_ABONNEMENTS_PAR_COMPTE} appareils.
 */

/** Plafond d'abonnements par compte : au-delà, le plus ancien est évincé. */
export const MAX_ABONNEMENTS_PAR_COMPTE = 10;

/** Paramètres liés maximum par requête D1 (limite de la plateforme). */
export const D1_MAX_PARAMETRES_LIES = 100;
export interface PushSubscriptionRow {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

/**
 * Enregistre (ou réassigne) un abonnement. Un endpoint **nouveau pour ce
 * compte** (création ou réassignation depuis un autre compte) évince d'abord
 * les plus anciens abonnements du compte au-delà du plafond (suppression
 * bornée à ce compte) ; la réassignation remet `created_at` à neuf
 * (l'appareil est neuf pour ce compte). Évictions + upsert en un seul
 * `batch` (transaction D1). Le comptage est lu hors du `batch` : deux PUT
 * concurrents d'endpoints nouveaux pour un même compte peuvent dépasser
 * le plafond d'un appareil, résorbé au PUT suivant (borne anti-abus souple,
 * pas un contrôle de sécurité).
 */
export async function upsertSubscription(
  db: D1Database,
  sub: { endpoint: string; userId: string; p256dh: string; auth: string },
): Promise<void> {
  const existant = await getSubscription(db, sub.endpoint);
  const evictions: D1PreparedStatement[] = [];
  if (existant?.user_id !== sub.userId) {
    const { results } = await db
      .prepare(
        `SELECT endpoint FROM push_subscriptions WHERE user_id = ?
         ORDER BY created_at ASC`,
      )
      .bind(sub.userId)
      .all<{ endpoint: string }>();
    const enTrop = results.length - (MAX_ABONNEMENTS_PAR_COMPTE - 1);
    for (const { endpoint } of results.slice(0, Math.max(0, enTrop))) {
      // Bornée au compte : un endpoint réassigné à un autre compte entre la
      // lecture et le batch (PUT concurrent) n'est jamais supprimé.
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

/** Abonnements de `userIds`, lus par lots de {@link D1_MAX_PARAMETRES_LIES}. */
export async function listSubscriptionsOfUsers(
  db: D1Database,
  userIds: readonly string[],
): Promise<PushSubscriptionRow[]> {
  const lignes: PushSubscriptionRow[] = [];
  for (let i = 0; i < userIds.length; i += D1_MAX_PARAMETRES_LIES) {
    const lot = userIds.slice(i, i + D1_MAX_PARAMETRES_LIES);
    const placeholders = lot.map(() => '?').join(', ');
    const { results } = await db
      .prepare(
        `SELECT * FROM push_subscriptions WHERE user_id IN (${placeholders})`,
      )
      .bind(...lot)
      .all<PushSubscriptionRow>();
    lignes.push(...results);
  }
  return lignes;
}
