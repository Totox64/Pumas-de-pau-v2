import { buildPushPayload } from '@block65/webcrypto-web-push';
import { isValidPushEndpoint } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import {
  deleteSubscriptionByEndpoint,
  listSubscriptionsOfUsers,
  type PushSubscriptionRow,
} from './subscriptions';

/**
 * Service d'émission interne du socle push — le contrat des émetteurs.
 * Best effort (spec §5) : appelé via `c.executionCtx.waitUntil(...)`, jamais
 * bloquant, pas de retry. Chaque envoi = 1 fetch sortant : la limite free
 * tier de ~50 sous-requêtes par requête entrante s'applique (point
 * d'escalade acté, spec §5 — sans objet pour l'auto-test).
 * Contenu chiffré de bout en bout (RFC 8291) ; règle DF : jamais de
 * nominatif de mineur dans `titre`/`corps`.
 */
export interface NotificationPush {
  readonly type: string;
  readonly titre: string;
  readonly corps: string;
  readonly url?: string;
}

const ICONE = '/icons/icon-192x192.png';

/** Icône de la barre d'état Android : silhouette blanche sur fond
 * transparent (seule l'opacité est lue), sans quoi Chrome affiche une cloche
 * générique. */
const BADGE = '/icons/badge-96x96.png';

/**
 * TTL explicite (secondes) passé à `buildPushPayload` : la lib applique un
 * défaut implicite de 60s si `options.ttl` est omis, insuffisant pour un
 * appareil hors-ligne/en veille. 24h laisse le temps à l'appareil de se
 * reconnecter avant que le push service abandonne l'envoi.
 */
const TTL_SECONDES = 24 * 60 * 60;

/** Origine du push service seule (jamais le chemin, pseudo-identifiant de
 * l'appareil — RGPD, spec §8) : sûre à logger. */
function origineDuPushService(endpoint: string): string {
  try {
    return new URL(endpoint).origin;
  } catch {
    return '(endpoint invalide)';
  }
}

/** Erreur réduite à son nom et son message, endpoint complet masqué (une
 * erreur fetch peut embarquer l'URL, pseudo-identifiant de l'appareil). */
function erreurSansEndpoint(cause: unknown, endpoint: string): string {
  const texte =
    cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
  return texte.split(endpoint).join(origineDuPushService(endpoint));
}

/** Payload au format ngsw : affichage et clic gérés par ngsw-worker.js. */
function payloadNgsw(notif: NotificationPush): string {
  return JSON.stringify({
    notification: {
      title: notif.titre,
      body: notif.corps,
      icon: ICONE,
      badge: BADGE,
      data: {
        type: notif.type,
        ...(notif.url
          ? {
              onActionClick: {
                default: {
                  operation: 'navigateLastFocusedOrOpen',
                  url: notif.url,
                },
              },
            }
          : {}),
      },
    },
  });
}

/**
 * Émet vers les appareils de `userIds` (résolus par l'appelant, spec §5).
 * Ne rejette jamais (contrat `waitUntil`) : un échec de lecture D1 est loggé.
 */
export async function envoyerPush(
  env: Bindings,
  userIds: readonly string[],
  notif: NotificationPush,
): Promise<void> {
  if (userIds.length === 0) return;
  let abonnements: PushSubscriptionRow[];
  try {
    abonnements = await listSubscriptionsOfUsers(env.DB, userIds);
  } catch (cause) {
    console.error('push: lecture des abonnements impossible', cause);
    return;
  }
  await envoyerAuxAbonnements(env, abonnements, notif);
}

/** Variante bas niveau (auto-test : un seul appareil déjà résolu). */
export async function envoyerAuxAbonnements(
  env: Bindings,
  abonnements: readonly PushSubscriptionRow[],
  notif: NotificationPush,
): Promise<void> {
  await Promise.allSettled(
    abonnements.map((abonnement) => envoyerA(env, abonnement, notif)),
  );
}

async function envoyerA(
  env: Bindings,
  abonnement: PushSubscriptionRow,
  notif: NotificationPush,
): Promise<void> {
  // Second garde anti-SSRF : seuls des PUT validés écrivent en D1, mais un
  // futur writer qui contournerait la validation ne doit rien faire sortir.
  if (!isValidPushEndpoint(abonnement.endpoint)) {
    console.error(
      `push: endpoint hors liste blanche ignoré (${origineDuPushService(abonnement.endpoint)})`,
    );
    return;
  }
  try {
    const requete = await buildPushPayload(
      { data: payloadNgsw(notif), options: { ttl: TTL_SECONDES } },
      {
        endpoint: abonnement.endpoint,
        expirationTime: null,
        keys: { p256dh: abonnement.p256dh, auth: abonnement.auth },
      },
      {
        subject: env.VAPID_SUBJECT,
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
      },
    );
    // Jamais de redirection suivie (anti-SSRF : l'hôte validé à l'entrée
    // est le seul contacté) ; un 3xx est un échec, abonnement conservé.
    const reponse = await fetch(abonnement.endpoint, {
      ...requete,
      redirect: 'manual',
    });
    if (reponse.status === 404 || reponse.status === 410) {
      // Abonnement expiré ou révoqué : purge silencieuse (spec §5).
      await deleteSubscriptionByEndpoint(env.DB, abonnement.endpoint);
    } else if (reponse.status >= 300 && reponse.status < 400) {
      console.error(
        `push: redirection refusée (${reponse.status}) pour ${origineDuPushService(abonnement.endpoint)}`,
      );
    } else if (!reponse.ok) {
      console.error(
        `push: envoi refusé (${reponse.status}) pour ${origineDuPushService(abonnement.endpoint)}`,
      );
    }
  } catch (cause) {
    console.error(
      `push: envoi impossible vers ${origineDuPushService(abonnement.endpoint)}`,
      erreurSansEndpoint(cause, abonnement.endpoint),
    );
  }
}
