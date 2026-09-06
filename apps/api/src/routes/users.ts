import { Hono } from 'hono';
import { AUTH_ERROR_CODES, isAssignableCircle } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { UserRepository, toUserDto } from '../auth/users';
import { requireRole } from '../middleware/auth';

/**
 * Endpoints de gestion des comptes réservés au `bureau-admin` (US001-BACK).
 *
 * `PUT /users/:id/role` attribue/retire un rôle. Le changement n'impacte
 * **pas** les sessions actives : il se reflète à la **prochaine session** de
 * l'utilisateur (la session KV fige les rôles au login — critère US-001).
 * Protégé par `requireRole('bureau-admin')` (DT-006).
 *
 * NOTE (Task 6) : ce fichier est réécrit intégralement par la Task 7
 * (routes comptes `GET/PUT/DELETE /users`) — patch minimal ici pour garder
 * l'application assemblable pendant la transition `requireCircle` → `requireRole`.
 */
export const usersRoute = new Hono<AppEnv>().put(
  '/users/:id/role',
  requireRole('bureau-admin'),
  async (c) => {
    const id = c.req.param('id');

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      body = null;
    }
    const role = (body as { role?: unknown } | null)?.role;

    if (!isAssignableCircle(role)) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.INVALID_ROLE,
        'Rôle non attribuable.'
      );
    }

    const users = new UserRepository(c.env.DB);
    const updated = await users.updateRole(id, role);
    if (!updated) {
      return error(
        c,
        404,
        AUTH_ERROR_CODES.USER_NOT_FOUND,
        'Utilisateur introuvable.'
      );
    }

    return c.json({ user: toUserDto(updated) }, 200);
  }
);
