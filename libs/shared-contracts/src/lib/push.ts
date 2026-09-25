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
} as const;

export type PushErrorCode =
  (typeof PUSH_ERROR_CODES)[keyof typeof PUSH_ERROR_CODES];

/** URL https absolue (les push services sont toujours en https). */
export function estEndpointPushValide(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * base64url strict, **sans padding** (RFC 4648 §5) : c'est le format que
 * produisent `PushSubscription.getKey()` côté navigateur et notre propre
 * helper de test (`testing/push-keys.ts`), qui rognent systématiquement le
 * `=` de fin. Alphabet standard `A-Za-z0-9_-` uniquement — `+`/`/` (base64
 * classique) et les espaces sont donc rejetés.
 */
function estBase64Url(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value);
}

/** Garde de validation d'entrée (endpoint https + clés base64url non vides). */
export function estAbonnementPushValide(
  body: unknown,
): body is PushSubscriptionRequest {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return (
    estEndpointPushValide(b['endpoint']) &&
    estBase64Url(b['p256dh']) &&
    estBase64Url(b['auth'])
  );
}

/**
 * Garde partagée DELETE `/abonnement` et POST `/test` : même forme
 * `{ endpoint }` (`PushUnsubscribeRequest`/`PushTestRequest`).
 */
export function estRequeteEndpointPush(
  body: unknown,
): body is PushUnsubscribeRequest {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return estEndpointPushValide(b['endpoint']);
}
