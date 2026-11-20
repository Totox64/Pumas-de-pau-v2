import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  MAX_CHILDREN,
  adultBirthDateCutoff,
  hasRole,
  isMinorAt,
} from '@pumas/shared-contracts';
import type { ChildResponse } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { notifyBoardOfNewAccount } from '../auth/new-account-notification';
import { rejectOrphanedSession } from '../auth/orphaned-session';
import { UserRepository, hasAccess } from '../auth/users';
import { parseChildIdentity } from '../family/child-request';
import { loadChild } from '../family/child-projection';
import { findLinkedChild } from '../family/family-access';
import { FamilyRepository } from '../family/family-repository';
import { runInBackground } from '../http/background-task';
import { noStore } from '../http/no-store';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import { requireAuth } from '../middleware/auth';

const INVALID_FIELDS = 'Champs invalides.';
const NOT_FOUND = 'Compte introuvable.';

/**
 * The signed-in parent's management of their children's accounts
 * (`/profil/enfants`, DF-021, DT-062). The parent is always the session's
 * account; every child passes through `findLinkedChild` before any read or
 * write (DT-006), and an unknown, unlinked or adult-with-access target gets
 * the same `404 USER_NOT_FOUND`.
 *
 * - `POST`: body (400), parent present (401) and adult (403), minor birth
 *   date (400 `CHILD_MUST_BE_MINOR`), `createChild` (409 limit), board
 *   notification in the background, 201.
 * - `PUT /:id`: body (400), linked child (404), child still a minor or
 *   an adult child (403), no minor → adult date (403), 200.
 * - `DELETE /:id`: linked child (404), adult child (403), last `bureau-admin`
 *   with access (409), deletion, 204.
 */
export const childrenRoute = new Hono<AppEnv>()
  .use('/profil/enfants/*', noStore, requireAuth)
  .post('/profil/enfants', async (c) => {
    const input = parseChildIdentity(await readJson(c));
    if (!input)
      return error(c, 400, AUTH_ERROR_CODES.VALIDATION_ERROR, INVALID_FIELDS);

    const parentId = c.get('session').userId;
    const users = new UserRepository(c.env.DB);
    const parent = await users.findById(parentId);
    if (!parent || !hasAccess(parent)) return rejectOrphanedSession(c);

    const now = new Date();
    if (isMinorAt(parent.birthDate, now))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Seul un majeur peut créer le compte d’un enfant.',
      );
    if (!isMinorAt(input.birthDate, now))
      return error(
        c,
        400,
        AUTH_ERROR_CODES.CHILD_MUST_BE_MINOR,
        'L’enfant doit être mineur.',
      );

    const childId = await new FamilyRepository(c.env.DB).createChild({
      parentId,
      ...input,
      cutoff: adultBirthDateCutoff(now),
    });
    if (!childId)
      return error(
        c,
        409,
        AUTH_ERROR_CODES.CHILDREN_LIMIT_REACHED,
        `Vous ne pouvez pas relier plus de ${MAX_CHILDREN} enfants.`,
      );

    // Same board notification as a registration (DF-009): best effort,
    // outside the response path.
    runInBackground(c, notifyBoardOfNewAccount(c.env));

    const child = await users.findById(childId);
    if (!child) throw new Error('Child creation failed: row not found');
    return c.json<ChildResponse>(
      { child: await loadChild(c.env, parentId, child, now) },
      201,
    );
  })
  .put('/profil/enfants/:id', async (c) => {
    const input = parseChildIdentity(await readJson(c));
    if (!input)
      return error(c, 400, AUTH_ERROR_CODES.VALIDATION_ERROR, INVALID_FIELDS);

    const parentId = c.get('session').userId;
    const now = new Date();
    const child = await findLinkedChild(
      c.env.DB,
      parentId,
      c.req.param('id'),
      now,
    );
    if (!child)
      return error(c, 404, AUTH_ERROR_CODES.USER_NOT_FOUND, NOT_FOUND);
    if (!isMinorAt(child.birthDate, now))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Vous ne pouvez plus modifier ce compte.',
      );
    if (!isMinorAt(input.birthDate, now))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN,
        'Seul le bureau peut modifier cette date de naissance. Contactez le bureau du club.',
      );

    await new FamilyRepository(c.env.DB).updateChildIdentity(child.id, input);
    const updated = await new UserRepository(c.env.DB).findById(child.id);
    if (!updated)
      return error(c, 404, AUTH_ERROR_CODES.USER_NOT_FOUND, NOT_FOUND);
    return c.json<ChildResponse>(
      { child: await loadChild(c.env, parentId, updated, now) },
      200,
    );
  })
  .delete('/profil/enfants/:id', async (c) => {
    const parentId = c.get('session').userId;
    const now = new Date();
    const users = new UserRepository(c.env.DB);
    const child = await findLinkedChild(
      c.env.DB,
      parentId,
      c.req.param('id'),
      now,
    );
    if (!child)
      return error(c, 404, AUTH_ERROR_CODES.USER_NOT_FOUND, NOT_FOUND);
    if (!isMinorAt(child.birthDate, now))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Vous ne pouvez plus supprimer ce compte.',
      );
    if (
      hasAccess(child) &&
      hasRole(child.roles, 'bureau-admin') &&
      (await users.countAdminsWithAccess()) <= 1
    )
      return error(
        c,
        409,
        AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN,
        'Le club doit conserver au moins un bureau-admin.',
      );

    await users.delete(child.id);
    return c.body(null, 204);
  });
