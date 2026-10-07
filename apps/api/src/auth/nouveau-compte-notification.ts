import { accountsUrl, type Role } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { envoyerPush, type NotificationPush } from '../push/envoyer';
import { reserverCreneauKv } from '../push/fenetre-kv';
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
 *   mécanisme que l'auto-test de `routes/push.ts`, `reserverCreneauKv`). Fenêtre approximative :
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
  url: accountsUrl('sans-role'),
};

/** Environ une notification « nouveau compte » par fenêtre de 10 min (approximatif). */
export const NOUVEAU_COMPTE_MIN_INTERVAL_MS = 10 * 60 * 1000;

/** Clé KV unique (pas liée à un compte) : horodatage du dernier envoi. */
export const CLE_DERNIER_ENVOI_NOUVEAU_COMPTE =
  'push-nouveau-compte:dernier-envoi';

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

  const permis = await reserverCreneauKv(
    env.CACHE,
    CLE_DERNIER_ENVOI_NOUVEAU_COMPTE,
    NOUVEAU_COMPTE_MIN_INTERVAL_MS,
    'push-nouveau-compte',
  );
  if (!permis) return;

  try {
    await envoyerPush(env, destinataires, NOTIFICATION_NOUVEAU_COMPTE);
  } catch (cause) {
    // `envoyerPush` ne rejette jamais par contrat ; ceinture et bretelles
    // pour ne jamais laisser une promesse rejetée dans `waitUntil`.
    console.error('push-nouveau-compte: envoi en échec', cause);
  }
}
