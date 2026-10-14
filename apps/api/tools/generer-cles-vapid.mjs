// Génère une paire VAPID (ECDSA P-256) au format base64url attendu par le
// protocole Web Push (RFC 8292) et par `apps/api/src/push/transport.ts`.
//
// Usage — une paire par environnement (dev, staging), à lancer une seule fois :
//   node apps/api/tools/generer-cles-vapid.mjs
//
// Sortie (deux lignes) :
//   VAPID_PUBLIC_KEY=<point P-256 brut, 65 octets, base64url>
//   VAPID_PRIVATE_KEY=<scalaire privé `d` du JWK, base64url>
//
// - Clé privée → SECRET Worker de l'env, jamais commitée :
//     wrangler secret put VAPID_PRIVATE_KEY --env <dev|staging>
// - Clé publique → `apps/api/wrangler.toml`, bloc `[env.<dev|staging>.vars]`
//   (non secrète, remise aux navigateurs pour s'abonner).
// Changer la paire d'un env invalide tous ses abonnements existants (les
// navigateurs devront se réabonner). La paire du `[vars]` top-level ne sert
// qu'au dev local (wrangler dev / miniflare).
//
// WebCrypto natif de Node (>= 20) : aucune dépendance.

const paire = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);
const jwk = await crypto.subtle.exportKey('jwk', paire.privateKey);
const brut = new Uint8Array(
  await crypto.subtle.exportKey('raw', paire.publicKey),
);
const base64url = (octets) => Buffer.from(octets).toString('base64url');

console.log(`VAPID_PUBLIC_KEY=${base64url(brut)}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
