import { createMiddleware } from 'hono/factory';
import { AUTH_ERROR_CODES, hasRole } from '@pumas/shared-contracts';
import type { Role } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { readSessionCookie } from '../auth/cookies';
import { getSession } from '../auth/session';
import { error } from '../http/responses';

/**
 * Autorisation **côté serveur** (DT-006). Rôles **indépendants** : une route
 * exige un rôle précis, sans hiérarchie. `requireAuth` n'exige qu'une session
 * valide (rôles vides inclus). `requireAnyRole` accepte un compte portant
 * **au moins un** des rôles listés.
 */
async function resolveSession(
  c: Parameters<Parameters<typeof createMiddleware<AppEnv>>[0]>[0],
) {
  const sessionId = await readSessionCookie(c);
  if (!sessionId) return null;
  return getSession(c.env.SESSIONS, sessionId);
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const session = await resolveSession(c);
  if (!session) {
    return error(
      c,
      401,
      AUTH_ERROR_CODES.UNAUTHENTICATED,
      'Authentification requise.',
    );
  }
  c.set('session', session);
  await next();
  return;
});

export function requireRole(role: Role) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const session = await resolveSession(c);
    if (!session) {
      return error(
        c,
        401,
        AUTH_ERROR_CODES.UNAUTHENTICATED,
        'Authentification requise.',
      );
    }
    if (!hasRole(session.roles, role)) {
      return error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle requis absent.');
    }
    c.set('session', session);
    await next();
    return;
  });
}

/** Au moins un des rôles listés (écrans ouverts à plusieurs rôles indépendants). */
export function requireAnyRole(...roles: readonly Role[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const session = await resolveSession(c);
    if (!session) {
      return error(
        c,
        401,
        AUTH_ERROR_CODES.UNAUTHENTICATED,
        'Authentification requise.',
      );
    }
    if (!roles.some((role) => hasRole(session.roles, role))) {
      return error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle requis absent.');
    }
    c.set('session', session);
    await next();
    return;
  });
}
