import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  adultBirthDateCutoff,
  isMinorAt,
} from '@pumas/shared-contracts';
import type { AccountDto } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { noStore } from '../http/no-store';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import { UserRepository, hasAccess, toAccountDto } from '../auth/users';
import { effectiveFamilyOf } from '../family/family-access';
import { FamilyRepository } from '../family/family-repository';
import { requireRole } from '../middleware/auth';

/**
 * Parent links of an account, `bureau-admin` only. Both routes are
 * idempotent and answer the child account with its effective links (DF-021).
 */
async function accountBody(
  db: D1Database,
  childId: string,
): Promise<{ account: AccountDto } | null> {
  const child = await new UserRepository(db).findById(childId);
  if (!child) return null;
  const now = new Date();
  const [reset, family] = await Promise.all([
    new PasswordResetRepository(db).stateFor(childId, now.toISOString()),
    effectiveFamilyOf(db, childId, now),
  ]);
  return { account: toAccountDto(child, now, reset, family) };
}

export const userParentsRoute = new Hono<AppEnv>()
  .use('/users/:id/parents/:parentId', noStore)
  .put(
    '/users/:id/parents/:parentId',
    requireRole('bureau-admin'),
    async (c) => {
      const id = c.req.param('id');
      const parentId = c.req.param('parentId');
      const users = new UserRepository(c.env.DB);
      const family = new FamilyRepository(c.env.DB);
      const child = await users.findById(id);
      if (!child)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      const now = new Date();
      if (!isMinorAt(child.birthDate, now))
        return error(
          c,
          409,
          AUTH_ERROR_CODES.CHILD_MUST_BE_MINOR,
          'Seul un compte mineur peut avoir un parent.',
        );
      const parent = parentId === id ? null : await users.findById(parentId);
      if (!parent || isMinorAt(parent.birthDate, now) || !hasAccess(parent))
        return error(
          c,
          409,
          AUTH_ERROR_CODES.PARENT_NOT_ELIGIBLE,
          'Un parent doit être un compte majeur avec accès.',
        );
      if (!(await family.isLinked(id, parentId))) {
        const linked = await family.link(
          id,
          parentId,
          adultBirthDateCutoff(now),
        );
        if (!linked) {
          return (await family.parentIdsOf(id)).length >= 2
            ? error(
                c,
                409,
                AUTH_ERROR_CODES.PARENTS_LIMIT_REACHED,
                'Un compte a au plus deux parents.',
              )
            : error(
                c,
                409,
                AUTH_ERROR_CODES.CHILDREN_LIMIT_REACHED,
                'Ce parent a déjà dix enfants.',
              );
        }
      }
      const body = await accountBody(c.env.DB, id);
      return body
        ? c.json(body, 200)
        : error(c, 404, AUTH_ERROR_CODES.USER_NOT_FOUND, 'Compte introuvable.');
    },
  )
  .delete(
    '/users/:id/parents/:parentId',
    requireRole('bureau-admin'),
    async (c) => {
      const id = c.req.param('id');
      const parentId = c.req.param('parentId');
      const child = await new UserRepository(c.env.DB).findById(id);
      if (!child)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      const family = new FamilyRepository(c.env.DB);
      if (await family.isLinked(id, parentId)) {
        if (!hasAccess(child) && (await family.parentIdsOf(id)).length === 1)
          return error(
            c,
            409,
            AUTH_ERROR_CODES.LAST_PARENT_FORBIDDEN,
            'Un compte sans accès garde au moins un parent.',
          );
        await family.unlink(id, parentId);
      }
      const body = await accountBody(c.env.DB, id);
      return body
        ? c.json(body, 200)
        : error(c, 404, AUTH_ERROR_CODES.USER_NOT_FOUND, 'Compte introuvable.');
    },
  );
