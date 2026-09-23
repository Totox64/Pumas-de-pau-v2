/**
 * Hachage de mots de passe **PBKDF2 via WebCrypto** (DT-012) — natif au runtime
 * Cloudflare Workers, zéro dépendance edge.
 *
 * Paramètres retenus (US001-BACK, à valider en gate — R3) :
 * - Algorithme : PBKDF2-HMAC-**SHA-256**.
 * - Sel : **16 octets** aléatoires **par utilisateur** (`crypto.getRandomValues`).
 * - Clé dérivée : **256 bits** (32 octets).
 * - Itérations : {@link PBKDF2_ITERATIONS}, **stockées par enregistrement** pour
 *   permettre de relever le paramètre plus tard **sans migration de schéma**.
 *
 * Compromis assumé (DT-012) : PBKDF2 est moins résistant qu'argon2 au matériel
 * dédié, mais natif et suffisant au vu de la volumétrie (DT-005) et du **budget
 * CPU du free tier Worker**. La valeur d'itérations est un compromis
 * sécurité/CPU à valider contre le CPU réel (OWASP 2023 vise 600k).
 */

/** Nombre d'itérations PBKDF2 par défaut appliqué aux nouveaux hachages. */
export const PBKDF2_ITERATIONS = 100_000;

const SALT_BYTES = 16;
const DERIVED_BITS = 256;
const HASH = 'SHA-256';

/** Mot de passe haché tel que persisté (aucune donnée en clair). */
export interface StoredPassword {
  /** Clé dérivée PBKDF2, encodée base64. */
  readonly hash: string;
  /** Sel aléatoire par utilisateur, encodé base64. */
  readonly salt: string;
  /** Itérations utilisées pour CE hachage (paramètre migrable). */
  readonly iterations: number;
}

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveBits(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: HASH },
    keyMaterial,
    DERIVED_BITS,
  );

  return new Uint8Array(derived);
}

/**
 * Compare deux séquences d'octets à **temps constant** (indépendant du nombre
 * d'octets communs) pour éviter les attaques temporelles sur la vérification.
 */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Hache `password` avec un sel aléatoire neuf et les itérations par défaut.
 * Retourne l'enregistrement à persister (hash + sel + itérations).
 */
export async function hashPassword(password: string): Promise<StoredPassword> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await deriveBits(password, salt, PBKDF2_ITERATIONS);

  return {
    hash: toBase64(derived),
    salt: toBase64(salt),
    iterations: PBKDF2_ITERATIONS,
  };
}

/**
 * Vérifie `password` contre un enregistrement stocké, en réutilisant le sel et
 * les itérations de CET enregistrement. Comparaison à temps constant.
 */
export async function verifyPassword(
  password: string,
  stored: StoredPassword,
): Promise<boolean> {
  const salt = fromBase64(stored.salt);
  const derived = await deriveBits(password, salt, stored.iterations);
  return timingSafeEqual(derived, fromBase64(stored.hash));
}
