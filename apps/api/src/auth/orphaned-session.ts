import type { Context } from 'hono';
import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { clearSessionCookie, readSessionCookie } from './cookies';
import { destroySession } from './session';

/**
 * Valid session whose account no longer exists (orphaned session): destroys
 * the KV session, clears the cookie and answers `401 UNAUTHENTICATED`.
 */
export async function rejectOrphanedSession(
  c: Context<AppEnv>,
): Promise<Response> {
  const sessionId = await readSessionCookie(c);
  if (sessionId) await destroySession(c.env.SESSIONS, sessionId);
  clearSessionCookie(c);
  return error(c, 401, AUTH_ERROR_CODES.UNAUTHENTICATED, 'Session expirée.');
}
