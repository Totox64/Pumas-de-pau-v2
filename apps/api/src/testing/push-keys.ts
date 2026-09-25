/**
 * Clés jetables pour les tests du socle push : une vraie paire VAPID et de
 * vraies clés d'abonnement navigateur (ECDH P-256 + secret auth), pour que
 * le chiffrement RFC 8291 s'exécute réellement (la lib n'est pas mockée).
 */
function base64url(octets: Uint8Array): string {
  return btoa(String.fromCharCode(...octets))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function genererClesVapid(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  const paire = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await crypto.subtle.exportKey('jwk', paire.privateKey);
  const brut = new Uint8Array(
    await crypto.subtle.exportKey('raw', paire.publicKey),
  );
  return { publicKey: base64url(brut), privateKey: jwk.d as string };
}

export async function genererClesAbonnement(): Promise<{
  p256dh: string;
  auth: string;
}> {
  const paire = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const brut = new Uint8Array(
    await crypto.subtle.exportKey('raw', paire.publicKey),
  );
  return {
    p256dh: base64url(brut),
    auth: base64url(crypto.getRandomValues(new Uint8Array(16))),
  };
}

async function hmac(
  cle: Uint8Array<ArrayBuffer>,
  donnees: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey(
    'raw',
    cle,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, donnees));
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

const texte = (s: string): Uint8Array => new TextEncoder().encode(s);

/**
 * Abonnement navigateur simulé capable de **déchiffrer** ce qu'il reçoit
 * (côté user agent, RFC 8291 §3.4 + RFC 8188 à un seul enregistrement) :
 * vérifie de bout en bout l'interopérabilité du chiffrement et le payload
 * réellement livré à `ngsw-worker.js`.
 */
export async function genererAbonnementDechiffrable(): Promise<{
  p256dh: string;
  auth: string;
  dechiffrer(corps: Uint8Array): Promise<string>;
}> {
  const paire = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const cleUa = new Uint8Array(
    await crypto.subtle.exportKey('raw', paire.publicKey),
  );
  const secretAuth = crypto.getRandomValues(new Uint8Array(16));

  async function dechiffrer(corps: Uint8Array): Promise<string> {
    const sel = corps.slice(0, 16);
    const longueurCle = corps[20];
    const cleAs = corps.slice(21, 21 + longueurCle);
    const chiffre = corps.slice(21 + longueurCle);
    const publiqueAs = await crypto.subtle.importKey(
      'raw',
      cleAs,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const secretEcdh = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: publiqueAs },
        paire.privateKey,
        256,
      ),
    );
    const prkCle = await hmac(secretAuth, secretEcdh);
    const ikm = (
      await hmac(
        prkCle,
        concat(texte('WebPush: info\0'), cleUa, cleAs, new Uint8Array([1])),
      )
    ).slice(0, 32);
    const prk = await hmac(sel, ikm);
    const cek = (
      await hmac(
        prk,
        concat(texte('Content-Encoding: aes128gcm\0'), new Uint8Array([1])),
      )
    ).slice(0, 16);
    const nonce = (
      await hmac(
        prk,
        concat(texte('Content-Encoding: nonce\0'), new Uint8Array([1])),
      )
    ).slice(0, 12);
    const cle = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, [
      'decrypt',
    ]);
    const clair = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, cle, chiffre),
    );
    // Dernier enregistrement : contenu, délimiteur 0x02, puis zéros de bourrage.
    const fin = clair.lastIndexOf(2);
    return new TextDecoder().decode(clair.slice(0, fin));
  }

  return {
    p256dh: base64url(cleUa),
    auth: base64url(secretAuth),
    dechiffrer,
  };
}
