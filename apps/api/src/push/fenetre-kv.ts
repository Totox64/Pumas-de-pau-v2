/**
 * Fenêtre anti-rafale en KV, partagée par les émetteurs push (auto-test,
 * nouveau compte). Module neutre du socle : il ne connaît aucun émetteur.
 *
 * Renvoie `true` si un envoi est permis maintenant (et horodate la
 * réservation sous `cle`), `false` sinon. Ne rejette jamais.
 *
 * - Fenêtre **approximative** : la lecture puis l'écriture ne sont pas
 *   atomiques et KV est à cohérence éventuelle (environ 60 s entre points de
 *   présence) ; deux appels quasi simultanés peuvent tous deux passer.
 * - **Refus par défaut** sur tout échec KV ou valeur illisible. En
 *   particulier, KV refuse plus d'une écriture par seconde sur une même clé :
 *   un échec d'écriture signifie le plus souvent qu'un autre appel vient
 *   d'horodater la clé. Une valeur illisible se résorbe à l'expiration.
 * - TTL de l'horodatage : jamais sous l'intervalle qu'il garde, et d'au moins
 *   60 s (minimum accepté par KV).
 * - Les logs ne contiennent jamais la clé (elle peut porter un id de compte,
 *   DT-006) : seulement `libelleLog` et la cause.
 */
export async function reserverCreneauKv(
  cache: KVNamespace,
  cle: string,
  intervalleMs: number,
  libelleLog: string,
): Promise<boolean> {
  const maintenant = Date.now();
  let brut: string | null;
  try {
    brut = await cache.get(cle);
  } catch (cause) {
    console.error(`${libelleLog}: horodatage KV illisible`, cause);
    return false;
  }
  if (brut !== null) {
    const dernier = Number(brut);
    if (brut.trim() === '' || !Number.isFinite(dernier) || dernier <= 0) {
      console.error(`${libelleLog}: horodatage KV invalide`);
      return false;
    }
    if (maintenant - dernier < intervalleMs) return false;
  }
  try {
    await cache.put(cle, String(maintenant), {
      expirationTtl: Math.max(60, Math.ceil(intervalleMs / 1000)),
    });
  } catch (cause) {
    console.error(`${libelleLog}: horodatage KV non écrit`, cause);
    return false;
  }
  return true;
}
