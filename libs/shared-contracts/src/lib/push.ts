/**
 * Contrat du socle de notifications push (Web Push) — DT-013.
 * Un abonnement = un navigateur sur un appareil ; l'`endpoint` (URL https
 * du push service) est la clé fonctionnelle, `p256dh`/`auth` sont les clés
 * de chiffrement fournies par le navigateur (RFC 8291).
 */
export interface PushSubscriptionRequest {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export interface PushUnsubscribeRequest {
  readonly endpoint: string;
}

export interface PushTestRequest {
  readonly endpoint: string;
}

export interface PushPublicKeyResponse {
  readonly publicKey: string;
}

export const PUSH_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  SUBSCRIPTION_NOT_FOUND: 'PUSH_SUBSCRIPTION_NOT_FOUND',
  /** Auto-test relancé trop tôt (429, limite par compte côté serveur). */
  TEST_RATE_LIMITED: 'PUSH_TEST_RATE_LIMITED',
} as const;

export type PushErrorCode =
  (typeof PUSH_ERROR_CODES)[keyof typeof PUSH_ERROR_CODES];

/** Longueur maximale acceptée pour un `endpoint` (URL du push service). */
export const PUSH_ENDPOINT_MAX_LENGTH = 2048;

/** `p256dh` : point P-256 non compressé (65 octets) = 87 car. base64url. */
export const PUSH_P256DH_LENGTH = 87;

/** `auth` : secret d'authentification (16 octets) = 22 car. base64url. */
export const PUSH_AUTH_LENGTH = 22;

/**
 * Intervalle minimal entre deux auto-tests (`POST /push/test`) d'un même
 * compte : imposé par l'API (429 en deçà), repris par le front pour ne pas
 * proposer un envoi que le serveur refuserait.
 */
export const PUSH_TEST_MIN_INTERVAL_MS = 10_000;

/**
 * Push services autorisés (anti-SSRF : le Worker ne `fetch` que ces hôtes).
 * `*.` = n'importe quel sous-domaine, jamais le domaine parent lui-même ;
 * les autres entrées sont des hôtes exacts. Chrome/Edge (FCM), Firefox
 * (Mozilla autopush), Edge historique (WNS), Safari (Apple).
 */
export const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  '*.push.services.mozilla.com',
  '*.notify.windows.com',
  'web.push.apple.com',
] as const;

/** Correspondance stricte : égalité exacte, ou suffixe sur frontière `.`. */
function estHoteDePushService(hote: string): boolean {
  return PUSH_SERVICE_HOSTS.some((autorise) => {
    if (!autorise.startsWith('*.')) return hote === autorise;
    const suffixe = autorise.slice(1); // « .push.services.mozilla.com »
    return hote.length > suffixe.length && hote.endsWith(suffixe);
  });
}

/**
 * URL https d'un push service de la liste blanche, port par défaut, sans
 * identifiants, d'au plus {@link PUSH_ENDPOINT_MAX_LENGTH} caractères.
 */
export function isValidPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > PUSH_ENDPOINT_MAX_LENGTH) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    estHoteDePushService(url.hostname)
  );
}

/**
 * base64url strict, **sans padding** (RFC 4648 §5), de longueur exacte :
 * c'est le format que produisent `PushSubscription.getKey()` côté navigateur
 * et notre propre helper de test (`testing/push-keys.ts`), qui rognent
 * systématiquement le `=` de fin. Alphabet `A-Za-z0-9_-` uniquement —
 * `+`/`/` (base64 classique) et les espaces sont donc rejetés.
 */
function estBase64UrlDeLongueur(
  value: unknown,
  longueur: number,
): value is string {
  return (
    typeof value === 'string' &&
    value.length === longueur &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

/** Garde de validation d'entrée (endpoint autorisé + clés aux tailles exactes). */
export function isValidPushSubscription(
  body: unknown,
): body is PushSubscriptionRequest {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return (
    isValidPushEndpoint(b['endpoint']) &&
    estBase64UrlDeLongueur(b['p256dh'], PUSH_P256DH_LENGTH) &&
    estBase64UrlDeLongueur(b['auth'], PUSH_AUTH_LENGTH)
  );
}

/**
 * Garde partagée DELETE `/abonnement` et POST `/test` : même forme
 * `{ endpoint }` (`PushUnsubscribeRequest`/`PushTestRequest`).
 */
export function isPushEndpointRequest(
  body: unknown,
): body is PushUnsubscribeRequest {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return isValidPushEndpoint(b['endpoint']);
}
