import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import { AUTH_ERROR_CODES, hasRole } from '@pumas/shared-contracts';
import type { Role } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { readSessionCookie } from '../auth/cookies';
import { rejectOrphanedSession } from '../auth/orphaned-session';
import { destroySession, getSession } from '../auth/session';
import type { SessionData } from '../auth/session';
import { UserRepository } from '../auth/users';
import { error } from '../http/responses';

/**
 * **Server-side** authorization (DT-006). **Independent** roles: a route
 * requires a specific role, with no hierarchy. `requireAuth` only requires a
 * valid session (empty roles included). `requireAnyRole` accepts an account
 * holding **at least one** of the listed roles.
 *
 * A session is valid while its generation equals the account's current
 * `session_generation`; checks run in this order: no session => 401,
 * revoked/stale/orphaned => 401, missing role => 403.
 */
async function resolveSession(
  c: Context<AppEnv>,
): Promise<SessionData | Response> {
  const sessionId = await readSessionCookie(c);
  const session = sessionId
    ? await getSession(c.env.SESSIONS, sessionId)
    : null;
  if (!sessionId || !session) {
    return error(
      c,
      401,
      AUTH_ERROR_CODES.UNAUTHENTICATED,
      'Authentification requise.',
    );
  }
  const current = await new UserRepository(c.env.DB).sessionGeneration(
    session.userId,
  );
  if (current === null) return rejectOrphanedSession(c);
  // The cookie is deliberately NOT cleared: a request sent with the old cookie
  // before a password-change rotation must not erase the new cookie.
  if (current !== session.generation) {
    await destroySession(c.env.SESSIONS, sessionId);
    return error(c, 401, AUTH_ERROR_CODES.UNAUTHENTICATED, 'Session expirée.');
  }
  return session;
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const session = await resolveSession(c);
  if (session instanceof Response) return session;
  c.set('session', session);
  await next();
  return;
});

export function requireRole(role: Role) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const session = await resolveSession(c);
    if (session instanceof Response) return session;
    if (!hasRole(session.roles, role)) {
      return error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle requis absent.');
    }
    c.set('session', session);
    await next();
    return;
  });
}

/** At least one of the listed roles (screens open to several independent roles). */
export function requireAnyRole(...roles: readonly Role[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const session = await resolveSession(c);
    if (session instanceof Response) return session;
    if (!roles.some((role) => hasRole(session.roles, role))) {
      return error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle requis absent.');
    }
    c.set('session', session);
    await next();
    return;
  });
}
