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

/**
 * Limite de l'auto-test, par compte : un envoi au plus toutes les
 * `PUSH_TEST_MIN_INTERVAL_MS` (contrat partagé avec le front). Horodatage
 * du dernier envoi en KV `CACHE` (état éphémère, hors sessions), TTL d'au
 * moins 60 s (minimum KV) ; best effort (KV est à cohérence éventuelle entre
 * points de présence).
 */
const KV_TTL_MIN_SECONDES = 60;
/** TTL de l'horodatage : jamais plus court que l'intervalle qu'il garde. */
const TTL_DERNIER_TEST_SECONDES = Math.max(
  KV_TTL_MIN_SECONDES,
  Math.ceil(PUSH_TEST_MIN_INTERVAL_MS / 1000),
);
const cleDernierTest = (userId: string) => `push-test:${userId}`;
const refusCadence = (c: Context<AppEnv>) =>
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
  const corps = await readJson(c);
  if (!isValidPushSubscription(corps)) {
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
  const corps = await readJson(c);
  if (!isPushEndpointRequest(corps)) {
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
  const corps = await readJson(c);
  if (!isPushEndpointRequest(corps)) {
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
  const cle = cleDernierTest(abonnement.user_id);
  let brut: string | null;
  try {
    brut = await c.env.CACHE.get(cle);
  } catch (cause) {
    // Horodatage illisible : refus par défaut (429), comme un échec
    // d'écriture ci-dessous, plutôt qu'un 500 ou un envoi non limité.
    console.error('push-test: horodatage KV illisible', cause);
    return refusCadence(c);
  }
  const maintenant = Date.now();
  if (brut !== null) {
    const dernier = Number(brut);
    if (!Number.isFinite(dernier) || dernier <= 0) {
      // Valeur que cette route n'écrit jamais (`String(Date.now())`) : refus
      // par défaut aussi, résorbé à l'expiration de la clé.
      console.error('push-test: horodatage KV invalide');
      return refusCadence(c);
    }
    if (maintenant - dernier < PUSH_TEST_MIN_INTERVAL_MS) {
      return refusCadence(c);
    }
  }
  try {
    await c.env.CACHE.put(cle, String(maintenant), {
      expirationTtl: TTL_DERNIER_TEST_SECONDES,
    });
  } catch (cause) {
    // KV refuse plus d'une écriture par seconde sur une même clé : un échec
    // d'écriture sur cette clé signifie qu'un autre test vient tout juste
    // d'y être horodaté. Refus par défaut (429), pas d'envoi — plutôt que de
    // risquer de dépasser la cadence sur un accès concurrent. Rien
    // d'identifiant dans le log (clé = id de compte seul).
    console.error('push-test: horodatage KV non écrit', cause);
    return refusCadence(c);
  }
  // Best effort hors du chemin de réponse (spec §5) : 202 = accepté, la
  // réception n'est pas garantie (le front l'affiche tel quel, écran 03).
  c.executionCtx.waitUntil(
    envoyerAuxAbonnements(c.env, [abonnement], NOTIFICATION_TEST),
  );
  return c.body(null, 202);
});
