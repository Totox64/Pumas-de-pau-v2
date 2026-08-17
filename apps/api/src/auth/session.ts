import type { AssignableCircle } from '@pumas/shared-contracts';
import type { UserRecord } from './users';

/**
 * Gestion des sessions en **KV** (`SESSIONS`, DT-004/DT-005). La session est la
 * **source de vérité de l'autorisation en vigueur** : elle **fige le rôle au
 * login**. Un changement de rôle en base (D1) ne se répercute donc qu'à la
 * **prochaine session** de l'utilisateur (critère US-001), sans invalider les
 * sessions actives.
 *
 * Le lien navigateur ↔ session est porté par un **cookie signé** (cf.
 * `cookies.ts`) ; ce module ne manipule que le contenu stocké côté KV.
 */

/** Durée de vie d'une session : 7 jours (TTL KV + `Max-Age` du cookie). */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Préfixe des clés de session en KV. */
const KEY_PREFIX = 'session:';

/** Données de session (instantané pris au login). */
export interface SessionData {
  readonly userId: string;
  readonly email: string;
  readonly role: AssignableCircle;
}

/** Nombre d'octets d'entropie de l'identifiant de session. */
const SESSION_ID_BYTES = 32;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Crée une session pour `user` et la persiste en KV avec un TTL. Retourne
 * l'identifiant de session (à placer dans le cookie signé).
 */
export async function createSession(
  kv: KVNamespace,
  user: UserRecord
): Promise<string> {
  const sessionId = base64Url(
    crypto.getRandomValues(new Uint8Array(SESSION_ID_BYTES))
  );
  const data: SessionData = {
    userId: user.id,
    email: user.email,
    role: user.role,
  };
  await kv.put(KEY_PREFIX + sessionId, JSON.stringify(data), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
  return sessionId;
}

/** Récupère les données d'une session par son identifiant, ou `null`. */
export async function getSession(
  kv: KVNamespace,
  sessionId: string
): Promise<SessionData | null> {
  const raw = await kv.get(KEY_PREFIX + sessionId);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionData;
  } catch {
    return null;
  }
}

/** Détruit une session (logout). */
export async function destroySession(
  kv: KVNamespace,
  sessionId: string
): Promise<void> {
  await kv.delete(KEY_PREFIX + sessionId);
}
