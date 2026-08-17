import { createMiddleware } from 'hono/factory';
import { AUTH_ERROR_CODES, hasCircle } from '@pumas/shared-contracts';
import type { Circle } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { readSessionCookie } from '../auth/cookies';
import { getSession } from '../auth/session';
import { error } from '../http/responses';

/**
 * Middlewares d'**autorisation côté serveur** — cœur du cloisonnement des 4
 * cercles (DT-006 / US-010). Le front ne fait **jamais** foi : toute route
 * interne passe par ces gardes **avant** son handler.
 *
 * Chaîne appliquée :
 * 1. lecture + vérification du **cookie signé** (signature HMAC) ;
 * 2. résolution de la **session KV** (source de vérité du rôle en vigueur) ;
 * 3. contrôle du **cercle minimal** requis (hiérarchie de privilèges).
 *
 * Réponses : `401 UNAUTHENTICATED` si non authentifié (public non connecté —
 * « invité à se connecter »), `403 FORBIDDEN` si authentifié mais cercle
 * insuffisant. En cas de succès, la session est exposée via `c.set('session')`.
 */
export function requireCircle(minimum: Circle) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const sessionId = await readSessionCookie(c);
    if (!sessionId) {
      return error(
        c,
        401,
        AUTH_ERROR_CODES.UNAUTHENTICATED,
        'Authentification requise.'
      );
    }

    const session = await getSession(c.env.SESSIONS, sessionId);
    if (!session) {
      return error(
        c,
        401,
        AUTH_ERROR_CODES.UNAUTHENTICATED,
        'Authentification requise.'
      );
    }

    if (!hasCircle(session.role, minimum)) {
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Accès réservé à un rôle supérieur.'
      );
    }

    c.set('session', session);
    await next();
    return;
  });
}

/**
 * Exige un utilisateur **authentifié** (n'importe quel cercle connecté). Un
 * `public` non connecté est refusé (401).
 */
export const requireAuth = requireCircle('membre-joueur');
