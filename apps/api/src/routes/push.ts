import { Hono } from 'hono';
import {
  PUSH_ERROR_CODES,
  estAbonnementPushValide,
  estEndpointPushValide,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { requireAuth } from '../middleware/auth';
import { envoyerAuxAbonnements, type NotificationPush } from '../push/envoyer';
import {
  deleteSubscriptionOfUser,
  getSubscription,
  upsertSubscription,
} from '../push/subscriptions';

/**
 * Socle de notifications push (spec 2026-09-25, §4). Tout en `requireAuth` :
 * l'abonnement est un réglage du compte connecté, borné à ses propres
 * appareils. Le PUT réassigne un endpoint déjà connu (navigateur partagé).
 */
export const pushRoute = new Hono<AppEnv>();

/** Contenu de l'auto-test (maquette écran 05). Aucun nominatif (DF). */
const NOTIFICATION_TEST: NotificationPush = {
  type: 'test',
  titre: 'Notifications activées',
  corps: 'Cet appareil recevra les notifications du club.',
  url: '/notifications',
};

pushRoute.get('/push/cle-publique', requireAuth, (c) =>
  c.json({ publicKey: c.env.VAPID_PUBLIC_KEY }),
);

pushRoute.put('/push/abonnement', requireAuth, async (c) => {
  const corps = await c.req.json().catch(() => null);
  if (!estAbonnementPushValide(corps)) {
    return error(
      c,
      400,
      PUSH_ERROR_CODES.VALIDATION_ERROR,
      'Abonnement push invalide.',
    );
  }
  await upsertSubscription(c.env.DB, {
    endpoint: corps.endpoint,
    userId: c.get('session').userId,
    p256dh: corps.p256dh,
    auth: corps.auth,
  });
  return c.body(null, 204);
});

pushRoute.delete('/push/abonnement', requireAuth, async (c) => {
  const corps = (await c.req.json().catch(() => null)) as {
    endpoint?: unknown;
  } | null;
  if (!corps || !estEndpointPushValide(corps.endpoint)) {
    return error(
      c,
      400,
      PUSH_ERROR_CODES.VALIDATION_ERROR,
      'Endpoint invalide.',
    );
  }
  // Borné au compte courant ; idempotent (204 même si rien à supprimer).
  await deleteSubscriptionOfUser(
    c.env.DB,
    corps.endpoint,
    c.get('session').userId,
  );
  return c.body(null, 204);
});

pushRoute.post('/push/test', requireAuth, async (c) => {
  const corps = (await c.req.json().catch(() => null)) as {
    endpoint?: unknown;
  } | null;
  if (!corps || !estEndpointPushValide(corps.endpoint)) {
    return error(
      c,
      400,
      PUSH_ERROR_CODES.VALIDATION_ERROR,
      'Endpoint invalide.',
    );
  }
  const abonnement = await getSubscription(c.env.DB, corps.endpoint);
  if (!abonnement || abonnement.user_id !== c.get('session').userId) {
    return error(
      c,
      404,
      PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND,
      'Abonnement inconnu pour ce compte.',
    );
  }
  // Best effort hors du chemin de réponse (spec §5) : 202 = accepté, la
  // réception n'est pas garantie (le front l'affiche tel quel, écran 03).
  c.executionCtx.waitUntil(
    envoyerAuxAbonnements(c.env, [abonnement], NOTIFICATION_TEST),
  );
  return c.body(null, 202);
});
