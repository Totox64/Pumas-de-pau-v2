// Generates a VAPID key pair (ECDSA P-256) in the base64url format expected by
// the Web Push protocol (RFC 8292) and by `apps/api/src/push/transport.ts`.
//
// Usage: one pair per environment (dev, staging, prod), run once:
//   node apps/api/tools/generate-vapid-keys.mjs
//
// Output (two lines):
//   VAPID_PUBLIC_KEY=<raw P-256 point, 65 bytes, base64url>
//   VAPID_PRIVATE_KEY=<private scalar `d` of the JWK, base64url>
//
// - Private key → `VAPID_PRIVATE_KEY` secret of the GitHub environment
//   (dev, staging or prod), pushed to the Worker by the deploy pipeline; never
//   committed.
// - Public key → `apps/api/wrangler.toml`, `[env.<env>.vars]` block (not
//   secret, handed to browsers to subscribe).
// Changing an env's pair invalidates all its existing subscriptions (browsers
// must subscribe again). The pair of the top-level `[vars]` only serves local
// development (wrangler dev / miniflare).
//
// Node's native WebCrypto (>= 20): no dependency.

const keyPair = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);
const jwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
const rawPublicKey = new Uint8Array(
  await crypto.subtle.exportKey('raw', keyPair.publicKey),
);
const base64url = (bytes) => Buffer.from(bytes).toString('base64url');

console.log(`VAPID_PUBLIC_KEY=${base64url(rawPublicKey)}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
