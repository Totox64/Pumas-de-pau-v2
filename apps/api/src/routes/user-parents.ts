import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  MAX_CHILDREN,
  MAX_PARENTS,
  adultBirthDateCutoff,
  hasRole,
  isMinorAt,
} from '@pumas/shared-contracts';
import {
  convenePlayerOfGainedTeams,
  otherEventsInviting,
} from '../attendance/team-joined-convocation';
import type { AppEnv } from '../bindings';
import { runInBackground } from '../http/background-task';
import { error } from '../http/responses';
import { noStore } from '../http/no-store';
import { UserRepository, hasAccess, isUniqueViolation } from '../auth/users';
import { loadAccountDto } from '../family/family-access';
import { FamilyRepository } from '../family/family-repository';
import { requireRole } from '../middleware/auth';

function notFound(c: Context<AppEnv>): Response {
  return error(c, 404, AUTH_ERROR_CODES.USER_NOT_FOUND, 'Compte introuvable.');
}

/** `200 { account }`: the child account with its effective links. */
async function accountResponse(
  c: Context<AppEnv>,
  childId: string,
): Promise<Response> {
  const account = await loadAccountDto(c.env.DB, childId);
  return account ? c.json({ account }, 200) : notFound(c);
}

/**
 * Links `parentId` to `childId`; `false` when a limit is reached. A link
 * inserted meanwhile by an identical request counts as done, whether it
 * makes the insert collide or fills the last parent slot.
 */
async function linkOnce(
  family: FamilyRepository,
  childId: string,
  parentId: string,
  now: Date,
): Promise<boolean> {
  try {
    if (await family.link(childId, parentId, adultBirthDateCutoff(now))) {
      return true;
    }
  } catch (err) {
    if (isUniqueViolation(err, 'user_parents.user_id')) return true;
    throw err;
  }
  return family.isLinked(childId, parentId);
}

/**
 * Parent links of an account, `bureau-admin` only. Both routes are
 * idempotent and answer the child account with its effective links (DF-021).
 * Linking a child who holds a role gives the parent the `parent` role without
 * revoking their sessions, and convenes them when it invites them to an
 * « Autre ».
 */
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
      if (!child) return notFound(c);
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
        // Read before the write, like `PUT /users/:id`: only a parent who
        // gains the role is convened (none when the child has no role).
        const invitedBefore = hasRole(parent.roles, 'parent')
          ? null
          : await otherEventsInviting(c.env.DB, parentId);
        if (await linkOnce(family, id, parentId, now)) {
          runInBackground(
            c,
            convenePlayerOfGainedTeams(
              c.env,
              parentId,
              [],
              c.get('session').userId,
              invitedBefore,
            ),
          );
          return accountResponse(c, id);
        }
        return (await family.parentIdsOf(id)).length >= MAX_PARENTS
          ? error(
              c,
              409,
              AUTH_ERROR_CODES.PARENTS_LIMIT_REACHED,
              `Un compte a au plus ${MAX_PARENTS} parents.`,
            )
          : error(
              c,
              409,
              AUTH_ERROR_CODES.CHILDREN_LIMIT_REACHED,
              `Ce parent a déjà ${MAX_CHILDREN} enfants.`,
            );
      }
      return accountResponse(c, id);
    },
  )
  .delete(
    '/users/:id/parents/:parentId',
    requireRole('bureau-admin'),
    async (c) => {
      const id = c.req.param('id');
      const parentId = c.req.param('parentId');
      const child = await new UserRepository(c.env.DB).findById(id);
      if (!child) return notFound(c);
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
      return accountResponse(c, id);
    },
  );
