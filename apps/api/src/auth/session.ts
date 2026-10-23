import type { Role } from '@pumas/shared-contracts';
import type { UserRecord } from './users';

/**
 * Sessions in **KV** (DT-004/005). A session **freezes the roles at login**:
 * a database change only applies at the next login. It also carries the
 * account's `session_generation` at login: the auth middleware rejects it once
 * the account's generation has moved on. A `user-sessions:<userId>` index
 * (list of ids) allows **revoking every session** of an account, e.g. when it
 * is deleted.
 */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const KEY_PREFIX = 'session:';
const USER_INDEX_PREFIX = 'user-sessions:';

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

async function readIndex(kv: KVNamespace, userId: string): Promise<string[]> {
  const raw = await kv.get(USER_INDEX_PREFIX + userId);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

async function writeIndex(
  kv: KVNamespace,
  userId: string,
  ids: string[],
): Promise<void> {
  await kv.put(USER_INDEX_PREFIX + userId, JSON.stringify(ids), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
}

/** Creates a session (frozen roles) and adds it to the user index. */
export async function createSession(
  kv: KVNamespace,
  user: UserRecord,
): Promise<string> {
  const sessionId = base64Url(
    crypto.getRandomValues(new Uint8Array(SESSION_ID_BYTES)),
  );
  const data: SessionData = {
    userId: user.id,
    email: user.email,
    roles: [...user.roles],
    generation: user.sessionGeneration,
  };
  await kv.put(KEY_PREFIX + sessionId, JSON.stringify(data), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
  const ids = await readIndex(kv, user.id);
  await writeIndex(kv, user.id, [...ids, sessionId]);
  return sessionId;
}

/** Returns a session, or `null`. */
export async function getSession(
  kv: KVNamespace,
  sessionId: string,
): Promise<SessionData | null> {
  const raw = await kv.get(KEY_PREFIX + sessionId);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Omit<SessionData, 'generation'> & {
      generation?: unknown;
    };
    return {
      ...parsed,
      generation: typeof parsed.generation === 'number' ? parsed.generation : 0,
    };
  } catch {
    return null;
  }
}

/** Destroys a session (logout) and removes it from the user index. */
export async function destroySession(
  kv: KVNamespace,
  sessionId: string,
): Promise<void> {
  const session = await getSession(kv, sessionId);
  await kv.delete(KEY_PREFIX + sessionId);
  if (session) {
    const ids = await readIndex(kv, session.userId);
    await writeIndex(
      kv,
      session.userId,
      ids.filter((id) => id !== sessionId),
    );
  }
}

/** Revokes **every** session of an account (account deletion). */
export async function revokeUserSessions(
  kv: KVNamespace,
  userId: string,
): Promise<void> {
  const ids = await readIndex(kv, userId);
  await Promise.all(ids.map((id) => kv.delete(KEY_PREFIX + id)));
  await kv.delete(USER_INDEX_PREFIX + userId);
}

/**
 * Revokes every session of an account except `keepSessionId` (password
 * change). The index is always rewritten to the kept session only: it is
 * known valid (behind requireAuth), so it must stay revocable by later role
 * changes or deletion even if it was not indexed.
 */
export async function revokeOtherSessions(
  kv: KVNamespace,
  userId: string,
  keepSessionId: string,
): Promise<void> {
  const ids = await readIndex(kv, userId);
  await Promise.all(
    ids
      .filter((id) => id !== keepSessionId)
      .map((id) => kv.delete(KEY_PREFIX + id)),
  );
  await writeIndex(kv, userId, [keepSessionId]);
}
