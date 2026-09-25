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

/** Garde de validation d'entrée (endpoint https + clés non vides). */
export function estAbonnementPushValide(
  body: unknown,
): body is PushSubscriptionRequest {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return (
    estEndpointPushValide(b['endpoint']) &&
    typeof b['p256dh'] === 'string' &&
    b['p256dh'].length > 0 &&
    typeof b['auth'] === 'string' &&
    b['auth'].length > 0
  );
}
