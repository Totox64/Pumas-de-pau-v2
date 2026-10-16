import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  hasRole,
  isRole,
  parseHeldDiplomas,
  validBirthDate,
} from '@pumas/shared-contracts';
import type {
  Role,
  UpdateAccountRequest,
  UsersListResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import {
  LicenceAlreadyUsedError,
  UserRepository,
  toAccountDto,
  toOfficialAccountDto,
} from '../auth/users';
import type { UserRecord } from '../auth/users';
import { revokeUserSessions } from '../auth/session';
import { todayLocal } from '../evenements/clock';
import { requireAnyRole, requireRole } from '../middleware/auth';
import { CategoryRepository } from '../referentiel/categories';
import { TeamRepository } from '../referentiel/teams';

/**
 * Accounts page: `bureau-admin` (everything) or `officiel-admin` (accounts
 * with the `officiel` role or at least one diploma, diplomas only). List, full
 * replacement of the editable fields, deletion. **Server-side** safeguards: (a) the caller can neither drop their
 * own `bureau-admin` nor delete themselves; (b) never zero `bureau-admin`.
 * Check (b) runs before the write (DT-005 volumes: a race between two
 * simultaneous admins is accepted).
 */
function nonEmpty(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

function sameRoles(a: readonly Role[], b: readonly Role[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((r) => set.has(r));
}

function parseUpdate(body: unknown): UpdateAccountRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const firstName = nonEmpty(b['firstName']);
  const lastName = nonEmpty(b['lastName']);
  const birthDate = validBirthDate(b['birthDate']);
  if (!firstName || !lastName || !birthDate) return null;
  const licence = b['licenceNumber'];
  if (
    licence !== null &&
    (typeof licence !== 'number' || !Number.isInteger(licence) || licence < 0)
  )
    return null;
  const categoryId =
    b['categoryId'] === null ? null : nonEmpty(b['categoryId']);
  if (b['categoryId'] !== null && !categoryId) return null;
  const teamIds = b['teamIds'];
  if (
    !Array.isArray(teamIds) ||
    !teamIds.every((t) => typeof t === 'string' && t.length > 0)
  )
    return null;
  const roles = b['roles'];
  if (!Array.isArray(roles) || !roles.every(isRole)) return null;
  return {
    firstName,
    lastName,
    birthDate,
    licenceNumber: licence as number | null,
    categoryId,
    teamIds: [...new Set(teamIds as string[])],
    roles: [...new Set(roles as Role[])],
  };
}

/** Officiel-admin scope: `officiel` role or at least one diploma. */
function inOfficialsScope(u: UserRecord): boolean {
  return hasRole(u.roles, 'officiel') || u.diplomas.length > 0;
}

export const usersRoute = new Hono<AppEnv>()
  .get(
    '/users',
    requireAnyRole('bureau-admin', 'officiel-admin'),
    async (c) => {
      const users = new UserRepository(c.env.DB);
      // An officiel-admin without bureau-admin only sees the officials and diploma holders,
      // projected without superfluous data (GDPR): SERVER-side filtering,
      // never client-side.
      const body: UsersListResponse = hasRole(
        c.get('session').roles,
        'bureau-admin',
      )
        ? {
            scope: 'all',
            accounts: (await users.list()).map((u) => toAccountDto(u)),
          }
        : {
            scope: 'officiels',
            accounts: (await users.listOfficialsScope()).map(
              toOfficialAccountDto,
            ),
          };
      return c.json(body, 200);
    },
  )
  .put('/users/:id', requireRole('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const users = new UserRepository(c.env.DB);
    const existing = await users.findById(id);
    if (!existing)
      return error(
        c,
        404,
        AUTH_ERROR_CODES.USER_NOT_FOUND,
        'Compte introuvable.',
      );

    const input = parseUpdate(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Champs invalides.',
      );

    const session = c.get('session');
    const keepsAdmin = hasRole(input.roles, 'bureau-admin');
    const wasAdmin = hasRole(existing.roles, 'bureau-admin');
    if (session.userId === id && wasAdmin && !keepsAdmin) {
      return error(
        c,
        403,
        AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN,
        'Vous ne pouvez pas retirer votre propre rôle bureau-admin.',
      );
    }
    if (wasAdmin && !keepsAdmin && (await users.countAdmins()) <= 1) {
      return error(
        c,
        409,
        AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN,
        'Le club doit conserver au moins un bureau-admin.',
      );
    }
    if (
      input.licenceNumber !== null &&
      (await users.findByLicence(input.licenceNumber, id))
    ) {
      return error(
        c,
        409,
        AUTH_ERROR_CODES.LICENCE_ALREADY_USED,
        'Numéro de licence déjà utilisé.',
      );
    }
    if (
      input.categoryId &&
      !(await new CategoryRepository(c.env.DB).findById(input.categoryId))
    ) {
      return error(
        c,
        404,
        AUTH_ERROR_CODES.NOT_FOUND,
        'Catégorie introuvable.',
      );
    }
    const teams = new TeamRepository(c.env.DB);
    for (const teamId of input.teamIds) {
      if (!(await teams.findById(teamId)))
        return error(c, 404, AUTH_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    }

    try {
      const updated = await users.updateAccount(id, input);
      if (!updated)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      // Roles are frozen at login (DT-005): a role change only takes effect on
      // the next login. The account's sessions are revoked to make the
      // (de)escalation immediate (symmetric with deletion, DT-032).
      if (!sameRoles(existing.roles, updated.roles)) {
        await revokeUserSessions(c.env.SESSIONS, id);
      }
      return c.json({ account: toAccountDto(updated) }, 200);
    } catch (err) {
      if (err instanceof LicenceAlreadyUsedError) {
        return error(
          c,
          409,
          AUTH_ERROR_CODES.LICENCE_ALREADY_USED,
          'Numéro de licence déjà utilisé.',
        );
      }
      throw err;
    }
  })
  .put(
    '/users/:id/diplomas',
    requireAnyRole('bureau-admin', 'officiel-admin'),
    async (c) => {
      const id = c.req.param('id');
      const users = new UserRepository(c.env.DB);
      const existing = await users.findById(id);
      // Outside bureau-admin, a target outside the officials scope is
      // indistinguishable from a missing account (no existence oracle on the
      // other accounts).
      if (
        !existing ||
        (!hasRole(c.get('session').roles, 'bureau-admin') &&
          !inOfficialsScope(existing))
      ) {
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      }
      const diplomas = parseHeldDiplomas(await readJson(c), todayLocal());
      if (!diplomas)
        return error(
          c,
          400,
          AUTH_ERROR_CODES.VALIDATION_ERROR,
          'Diplômes invalides.',
        );
      // No session revocation: eligibility is read on every request.
      const saved = await users.replaceDiplomas(id, diplomas);
      if (!saved)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      return c.json({ diplomas: saved }, 200);
    },
  )
  .delete('/users/:id', requireRole('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const session = c.get('session');
    if (session.userId === id) {
      return error(
        c,
        403,
        AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN,
        'Vous ne pouvez pas supprimer votre propre compte.',
      );
    }
    const users = new UserRepository(c.env.DB);
    const existing = await users.findById(id);
    if (!existing)
      return error(
        c,
        404,
        AUTH_ERROR_CODES.USER_NOT_FOUND,
        'Compte introuvable.',
      );
    if (
      hasRole(existing.roles, 'bureau-admin') &&
      (await users.countAdmins()) <= 1
    ) {
      return error(
        c,
        409,
        AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN,
        'Le club doit conserver au moins un bureau-admin.',
      );
    }
    await users.delete(id);
    await revokeUserSessions(c.env.SESSIONS, id);
    return c.body(null, 204);
  });
