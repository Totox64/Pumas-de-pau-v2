import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  MAX_CHILDREN,
  MIN_PASSWORD_LENGTH,
  adultBirthDateCutoff,
  hasRole,
  isMinorAt,
} from '@pumas/shared-contracts';
import type { ChildResponse } from '@pumas/shared-contracts';
import {
  convenePlayerOfGainedTeams,
  otherEventsInviting,
} from '../attendance/team-joined-convocation';
import type { AppEnv } from '../bindings';
import { isLastAdmin, lastAdminForbidden } from '../auth/last-admin';
import { readSessionCookie, setSessionCookie } from '../auth/cookies';
import { notifyBoardOfNewAccount } from '../auth/new-account-notification';
import { rejectOrphanedSession } from '../auth/orphaned-session';
import { hashPassword, verifyPassword } from '../auth/password';
import { createSession, destroySession } from '../auth/session';
import {
  EmailAlreadyUsedError,
  UserRepository,
  hasAccess,
} from '../auth/users';
import {
  parseChangeEmail,
  parseChildIdentity,
  parseGiveAccess,
  parseRemoveAccess,
  parseUpdateChild,
} from '../family/child-request';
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

type ChildContext = Context<AppEnv>;

function notFound(c: ChildContext): Response {
  return error(c, 404, AUTH_ERROR_CODES.USER_NOT_FOUND, NOT_FOUND);
}

function emailAlreadyUsed(c: ChildContext): Response {
  return error(
    c,
    409,
    AUTH_ERROR_CODES.EMAIL_ALREADY_USED,
    'Cet email est déjà utilisé.',
  );
}

function accessAlreadyGiven(c: ChildContext): Response {
  return error(
    c,
    409,
    AUTH_ERROR_CODES.ACCESS_ALREADY_GIVEN,
    'Ce compte a déjà un accès.',
  );
}

function withoutAccess(c: ChildContext): Response {
  return error(
    c,
    409,
    AUTH_ERROR_CODES.ACCOUNT_WITHOUT_ACCESS,
    'Ce compte n’a pas d’accès.',
  );
}

/**
 * Checks the signed-in parent's current password; `null` when it matches,
 * otherwise the response to send. Runs before any email uniqueness check, so
 * that a wrong password never tells whether an email is taken.
 */
async function rejectWrongParentPassword(
  c: ChildContext,
  currentPassword: string,
): Promise<Response | null> {
  const parent = await new UserRepository(c.env.DB).findById(
    c.get('session').userId,
  );
  if (!parent || !hasAccess(parent)) return rejectOrphanedSession(c);
  if (await verifyPassword(currentPassword, parent.password)) return null;
  return error(
    c,
    403,
    AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD,
    'Mot de passe actuel incorrect.',
  );
}

/**
 * Replaces the current session when it lacks the `parent` role the account
 * just gained: roles are frozen at login (DT-005), and the parent stays
 * signed in. A session revoked meanwhile is left as is.
 *
 * Never rejects: the child is already written, so a failure must not turn the
 * response into a 500 (the parent would create it twice). The current session
 * is kept and the role comes with the next login.
 */
async function renewSessionWithParentRole(c: ChildContext): Promise<void> {
  const session = c.get('session');
  if (hasRole(session.roles, 'parent')) return;
  try {
    const fresh = await new UserRepository(c.env.DB).findById(session.userId);
    if (
      !fresh ||
      !hasAccess(fresh) ||
      fresh.sessionGeneration !== session.generation
    )
      return;
    // `requireAuth` guarantees a valid cookie, hence a session id.
    const oldSessionId = await readSessionCookie(c);
    await setSessionCookie(c, await createSession(c.env.SESSIONS, fresh));
    if (oldSessionId) await destroySession(c.env.SESSIONS, oldSessionId);
  } catch (cause) {
    console.error('profil: session non renouvelée', cause);
  }
}

/**
 * Response to a write that changed nothing: the link was deleted after the
 * check (404), otherwise `ifLinked` (the access changed meanwhile).
 */
async function unwritten(
  c: ChildContext,
  childId: string,
  ifLinked: (c: ChildContext) => Response,
): Promise<Response> {
  const linked = await new FamilyRepository(c.env.DB).isLinked(
    childId,
    c.get('session').userId,
  );
  return linked ? ifLinked(c) : notFound(c);
}

/** `200 ChildResponse` with the child as stored now. */
async function childResponse(
  c: ChildContext,
  childId: string,
  now: Date,
): Promise<Response> {
  const child = await new UserRepository(c.env.DB).findById(childId);
  if (!child) return notFound(c);
  return c.json<ChildResponse>(
    { child: await loadChild(c.env, c.get('session').userId, child, now) },
    200,
  );
}

/**
 * The signed-in parent's management of their children's accounts
 * (`/profil/enfants`, DF-021, DT-062). The parent is always the session's
 * account; every child passes through `findLinkedChild` before any read or
 * write (DT-006), and an unknown, unlinked or adult-with-access target gets
 * the same `404 USER_NOT_FOUND`.
 *
 * - `POST`: body (400), parent present (401) and adult (403), minor birth
 *   date (400 `CHILD_MUST_BE_MINOR`), `createChild` (409 limit), board
 *   notification and parent's convocation in the background, session renewed
 *   when it lacks `parent`, 201.
 * - `PUT /:id`: body (400, the optional contact details group included),
 *   linked child (404), adult child (403), no minor → adult date (403),
 *   identity and, when given, contact details written together, 200.
 * - `DELETE /:id`: linked child (404), adult child (403), last `bureau-admin`
 *   with access (409), deletion, 204.
 *
 * The three access routes check, in this order: body (400), linked child
 * (404), the parent's current password (403), the access state (409), then
 * the write (409 `EMAIL_ALREADY_USED`). Each write bumps the child's session
 * generation, so its open sessions end.
 *
 * Every write checks the link again in its own statements: a link deleted
 * after the check leaves the account untouched and gets the 404.
 * - `PUT /:id/acces`: no access yet (409 `ACCESS_ALREADY_GIVEN`, also when
 *   the other parent gave it meanwhile); 200, or 204 for an adult child,
 *   whose links are deleted.
 * - `PUT /:id/email`: has access (409 `ACCOUNT_WITHOUT_ACCESS`), 200.
 * - `DELETE /:id/acces`: has access (409), last `bureau-admin` (409), 200.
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

    // Read before the write, like `PUT /users/:id`: only an account that
    // gains the role is convened.
    const invitedBefore = hasRole(parent.roles, 'parent')
      ? null
      : await otherEventsInviting(c.env.DB, parentId);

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
    // The parent gained the role by their own action: they are convened too.
    runInBackground(
      c,
      convenePlayerOfGainedTeams(c.env, parentId, [], undefined, invitedBefore),
    );
    await renewSessionWithParentRole(c);

    const child = await users.findById(childId);
    if (!child) throw new Error('Child creation failed: row not found');
    return c.json<ChildResponse>(
      { child: await loadChild(c.env, parentId, child, now) },
      201,
    );
  })
  .put('/profil/enfants/:id', async (c) => {
    const input = parseUpdateChild(await readJson(c));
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
    if (!child) return notFound(c);
    if (!isMinorAt(child.birthDate, now))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.CHILD_IS_ADULT,
        'Vous ne pouvez plus modifier ce compte.',
      );
    if (!isMinorAt(input.birthDate, now))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN,
        'Seul le bureau peut modifier cette date de naissance. Contactez le bureau du club.',
      );

    const updated = await new FamilyRepository(c.env.DB).updateChild(
      { childId: child.id, parentId },
      input,
    );
    if (!updated) return notFound(c);
    return childResponse(c, child.id, now);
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
    if (!child) return notFound(c);
    if (!isMinorAt(child.birthDate, now))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.CHILD_IS_ADULT,
        'Vous ne pouvez plus supprimer ce compte.',
      );
    if (await isLastAdmin(users, child)) return lastAdminForbidden(c);

    const deleted = await new FamilyRepository(c.env.DB).deleteChild({
      childId: child.id,
      parentId,
    });
    if (!deleted) return notFound(c);
    return c.body(null, 204);
  })
  .put('/profil/enfants/:id/acces', async (c) => {
    const input = parseGiveAccess(await readJson(c));
    if (!input)
      return error(c, 400, AUTH_ERROR_CODES.VALIDATION_ERROR, INVALID_FIELDS);
    if (input.password.length < MIN_PASSWORD_LENGTH)
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`,
      );

    const parentId = c.get('session').userId;
    const now = new Date();
    const child = await findLinkedChild(
      c.env.DB,
      parentId,
      c.req.param('id'),
      now,
    );
    if (!child) return notFound(c);
    const denied = await rejectWrongParentPassword(c, input.currentPassword);
    if (denied) return denied;
    if (hasAccess(child)) return accessAlreadyGiven(c);

    // An adult with access is nobody's child any more (DF-021).
    const adult = !isMinorAt(child.birthDate, now);
    let given: boolean;
    try {
      given = await new FamilyRepository(c.env.DB).giveAccess(
        { childId: child.id, parentId },
        input.email,
        await hashPassword(input.password),
        { dropLinks: adult },
      );
    } catch (err) {
      if (err instanceof EmailAlreadyUsedError) return emailAlreadyUsed(c);
      throw err;
    }
    // The other parent gave access meanwhile: nothing was written.
    if (!given) return unwritten(c, child.id, accessAlreadyGiven);
    if (adult) return c.body(null, 204);
    return childResponse(c, child.id, now);
  })
  .put('/profil/enfants/:id/email', async (c) => {
    const input = parseChangeEmail(await readJson(c));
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
    if (!child) return notFound(c);
    const denied = await rejectWrongParentPassword(c, input.currentPassword);
    if (denied) return denied;
    if (!hasAccess(child)) return withoutAccess(c);

    let changed: boolean;
    try {
      changed = await new FamilyRepository(c.env.DB).changeEmail(
        { childId: child.id, parentId },
        input.email,
      );
    } catch (err) {
      if (err instanceof EmailAlreadyUsedError) return emailAlreadyUsed(c);
      throw err;
    }
    // The other parent removed access meanwhile: the email is unchanged.
    if (!changed) return unwritten(c, child.id, withoutAccess);
    return childResponse(c, child.id, now);
  })
  .delete('/profil/enfants/:id/acces', async (c) => {
    const input = parseRemoveAccess(await readJson(c));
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
    if (!child) return notFound(c);
    const denied = await rejectWrongParentPassword(c, input.currentPassword);
    if (denied) return denied;
    if (!hasAccess(child)) return withoutAccess(c);
    if (await isLastAdmin(new UserRepository(c.env.DB), child))
      return lastAdminForbidden(c);

    const removed = await new FamilyRepository(c.env.DB).removeAccess({
      childId: child.id,
      parentId,
    });
    if (!removed) return notFound(c);
    return childResponse(c, child.id, now);
  });
