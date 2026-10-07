import type { Role } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { envoyerPush, type NotificationPush } from '../push/envoyer';
import { UserRepository } from './users';

/**
 * Premier émetteur métier du socle push (DF-009) : à chaque inscription,
 * prévenir les `bureau-admin` qu'un compte attend ses rôles.
 *
 * - Contenu **fixe et anonyme** : aucun champ du nouveau compte n'entre dans
 *   le payload (DF-008, jamais de nominatif de mineur — tenu par
 *   construction), ni dans la clé KV, ni dans les logs.
 * - Appelé via `c.executionCtx.waitUntil(...)` par `routes/auth.ts` :
 *   **ne rejette jamais** (une exception non gérée dans `waitUntil` n'a
 *   aucun endroit où atterrir), best effort, sans retry (DT-038).
 * - Fenêtre anti-rafale : `register` est public, une rafale d'inscriptions
 *   ne doit pas devenir une rafale de pushs. Environ un envoi par
 *   {@link NOUVEAU_COMPTE_MIN_INTERVAL_MS}, horodaté en KV `CACHE` (même
 *   mécanisme que l'auto-test de `routes/push.ts`). Fenêtre approximative :
 *   lecture puis écriture KV non atomiques, KV éventuellement cohérent
 *   (~60 s entre points de présence) ; deux inscriptions quasi simultanées
 *   peuvent donc produire deux pushs, c'est accepté. Les destinataires sont
 *   résolus **avant** la fenêtre : sans aucun `bureau-admin`, rien n'est
 *   consommé.
 */
export const NOTIFICATION_NOUVEAU_COMPTE: NotificationPush = {
  type: 'nouveau-compte',
  titre: 'Nouveau compte à activer',
  corps:
    'Un nouveau compte attend ses rôles. Attribuez-lui ses accès depuis la page Comptes.',
  url: '/comptes?filtre=sans-role',
};

/** Environ une notification « nouveau compte » par fenêtre de 10 min (approximatif). */
export const NOUVEAU_COMPTE_MIN_INTERVAL_MS = 10 * 60 * 1000;

/** Clé KV unique (pas liée à un compte) : horodatage du dernier envoi. */
export const CLE_DERNIER_ENVOI_NOUVEAU_COMPTE =
  'push-nouveau-compte:dernier-envoi';

/** TTL KV : au moins 60 s (minimum accepté par KV), jamais sous l'intervalle. */
const TTL_DERNIER_ENVOI_SECONDES = Math.max(
  60,
  Math.ceil(NOUVEAU_COMPTE_MIN_INTERVAL_MS / 1000),
);

const ROLE_DESTINATAIRE: Role = 'bureau-admin';

/** Résout les `bureau-admin`, applique la fenêtre, pousse. Ne rejette jamais. */
export async function notifierBureauNouveauCompte(
  env: Bindings,
): Promise<void> {
  let destinataires: string[];
  try {
    destinataires = await new UserRepository(env.DB).idsWithRole(
      ROLE_DESTINATAIRE,
    );
  } catch (cause) {
    console.error('push-nouveau-compte: destinataires illisibles', cause);
    return;
  }
  if (destinataires.length === 0) return;

  if (!(await reserverFenetre(env.CACHE))) return;

  try {
    await envoyerPush(env, destinataires, NOTIFICATION_NOUVEAU_COMPTE);
  } catch (cause) {
    // `envoyerPush` ne rejette jamais par contrat ; ceinture et bretelles
    // pour ne jamais laisser une promesse rejetée dans `waitUntil`.
    console.error('push-nouveau-compte: envoi en échec', cause);
  }
}

/**
 * `true` si un envoi est permis maintenant (et l'horodate), `false` sinon.
 * Refus par défaut sur tout échec KV ou valeur illisible : un échec
 * d'écriture (KV refuse plus d'une écriture par seconde sur une même clé)
 * signifie le plus souvent qu'un autre envoi vient d'être horodaté.
 */
async function reserverFenetre(cache: KVNamespace): Promise<boolean> {
  const maintenant = Date.now();
  let dernier: string | null;
  try {
    dernier = await cache.get(CLE_DERNIER_ENVOI_NOUVEAU_COMPTE);
  } catch (cause) {
    console.error('push-nouveau-compte: horodatage KV illisible', cause);
    return false;
  }
  if (dernier !== null) {
    const horodatage = Number(dernier);
    if (
      dernier.trim() === '' ||
      !Number.isFinite(horodatage) ||
      horodatage <= 0
    ) {
      console.error('push-nouveau-compte: horodatage KV invalide');
      return false;
    }
    if (maintenant - horodatage < NOUVEAU_COMPTE_MIN_INTERVAL_MS) return false;
  }
  try {
    await cache.put(CLE_DERNIER_ENVOI_NOUVEAU_COMPTE, String(maintenant), {
      expirationTtl: TTL_DERNIER_ENVOI_SECONDES,
    });
  } catch (cause) {
    console.error('push-nouveau-compte: horodatage KV non écrit', cause);
    return false;
  }
  return true;
}
