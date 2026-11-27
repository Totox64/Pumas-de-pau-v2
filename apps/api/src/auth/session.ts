import { isRole, type Role } from '@pumas/shared-contracts';
import type { AccessUserRecord } from './users';

/**
 * Sessions in **KV** (DT-004/005). A session **freezes the roles at login**:
 * a database change only applies at the next login. It also carries the
 * account's `session_generation` at login: the auth middleware rejects it once
 * the account's generation has moved on, which is how every session of an
 * account is revoked at once (password or role change); a deleted account
 * is rejected as orphaned.
 */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const KEY_PREFIX = 'session:';

export interface SessionData {
  readonly userId: string;
  readonly email: string;
  readonly roles: readonly Role[];
  /** `users.session_generation` at login; legacy sessions count as 0. */
  readonly generation: number;
}

const SESSION_ID_BYTES = 32;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * The session data of an account as a login freezes it now: its current
 * roles and generation. Also the identity rebuilt from a signed answer link
 * (DT-065).
 */
export function sessionDataOf(user: AccessUserRecord): SessionData {
  return {
    userId: user.id,
    email: user.email,
    roles: [...user.roles],
    generation: user.sessionGeneration,
  };
}

/** Creates a session (frozen roles and generation). */
export async function createSession(
  kv: KVNamespace,
  user: AccessUserRecord,
): Promise<string> {
  const sessionId = base64Url(
    crypto.getRandomValues(new Uint8Array(SESSION_ID_BYTES)),
  );
  const data = sessionDataOf(user);
  await kv.put(KEY_PREFIX + sessionId, JSON.stringify(data), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
  return sessionId;
}

/**
 * Returns a session, or `null`. Roles outside the contract (a role withdrawn
 * after login) are dropped, like when they are read from D1.
 */
export async function getSession(
  kv: KVNamespace,
  sessionId: string,
): Promise<SessionData | null> {
  const raw = await kv.get(KEY_PREFIX + sessionId);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as
      | (Omit<SessionData, 'generation' | 'roles'> & {
          generation?: unknown;
          roles?: unknown;
        })
      | null;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.userId !== 'string'
    )
      return null;
    return {
      ...parsed,
      roles: Array.isArray(parsed.roles) ? parsed.roles.filter(isRole) : [],
      generation: typeof parsed.generation === 'number' ? parsed.generation : 0,
    };
  } catch {
    return null;
  }
}

/** Destroys a session (logout). */
export async function destroySession(
  kv: KVNamespace,
  sessionId: string,
): Promise<void> {
  await kv.delete(KEY_PREFIX + sessionId);
}
