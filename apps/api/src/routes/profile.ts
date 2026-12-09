import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  MIN_PASSWORD_LENGTH,
  isMinorAt,
} from '@pumas/shared-contracts';
import type {
  ChangePasswordRequest,
  ProfileResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { rejectOrphanedSession } from '../auth/orphaned-session';
import { hashPassword, verifyPassword } from '../auth/password';
import { readSessionCookie, setSessionCookie } from '../auth/cookies';
import { createSession, destroySession } from '../auth/session';
import {
  EmailAlreadyUsedError,
  UserRepository,
  hasAccess,
} from '../auth/users';
import { effectiveChildrenOf } from '../family/family-access';
import { noStore } from '../http/no-store';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { requireAuth } from '../middleware/auth';
import { loadProfile } from '../profile/profile-projection';
import { ProfileRepository } from '../profile/profile-repository';
import { parseUpdateProfile } from '../profile/profile-request';

/** Validates a `{ currentPassword, newPassword }` body. */
function parseChangePassword(body: unknown): ChangePasswordRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { currentPassword, newPassword } = body as Record<string, unknown>;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string')
    return null;
  return { currentPassword, newPassword };
}

/**
 * Self-service profile ("Mon profil"). The account is always the session's
 * (`session.userId`), never an id parameter (DT-006).
 *
 * `PUT /profil` checks, in this order: body validation, identity and
 * optional `contactDetails` group together (400, nothing written), account
 * still present (401), no minor → adult birth date (403), no adult with
 * children turned minor (409), current password when the email changes (403),
 * then email uniqueness on save (409). The password is checked before
 * uniqueness so the endpoint never reveals whether an email is registered
 * without the account's password. Identity and contact details are saved in
 * one batch; an absent group leaves the stored contact details unchanged.
 */
export const profileRoute = new Hono<AppEnv>()
  .use('/profil', noStore)
  .get('/profil', requireAuth, async (c) => {
    const profile = await loadProfile(c.env, c.get('session').userId);
    if (!profile) return rejectOrphanedSession(c);
    return c.json<ProfileResponse>({ profile }, 200);
  })
  .put('/profil', requireAuth, async (c) => {
    const input = parseUpdateProfile(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Champs invalides.',
      );

    const userId = c.get('session').userId;
    const existing = await new UserRepository(c.env.DB).findById(userId);
    if (!existing || !hasAccess(existing)) return rejectOrphanedSession(c);

    const now = new Date();
    const minorAfter = isMinorAt(input.birthDate, now);
    if (isMinorAt(existing.birthDate, now) && !minorAfter)
      return error(
        c,
        403,
        AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN,
        'Seul le bureau peut modifier cette date de naissance. Contactez le bureau du club.',
      );

    if (
      minorAfter &&
      !isMinorAt(existing.birthDate, now) &&
      (await effectiveChildrenOf(c.env.DB, userId, now)).length > 0
    )
      return error(
        c,
        409,
        AUTH_ERROR_CODES.HAS_CHILDREN_FORBIDDEN,
        'Vous avez des enfants reliés : votre compte ne peut pas devenir mineur.',
      );

    if (
      input.email !== existing.email &&
      (input.currentPassword === undefined ||
        !(await verifyPassword(input.currentPassword, existing.password)))
    )
      return error(
        c,
        403,
        AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD,
        'Mot de passe actuel incorrect.',
      );

    const { firstName, lastName, birthDate, email, contactDetails } = input;
    try {
      await new ProfileRepository(c.env.DB).saveProfile(
        userId,
        { firstName, lastName, birthDate, email },
        contactDetails,
      );
    } catch (err) {
      if (err instanceof EmailAlreadyUsedError)
        return error(
          c,
          409,
          AUTH_ERROR_CODES.EMAIL_ALREADY_USED,
          'Cet email est déjà utilisé.',
        );
      throw err;
    }

    const profile = await loadProfile(c.env, userId, now);
    if (!profile) return rejectOrphanedSession(c);
    return c.json<ProfileResponse>({ profile }, 200);
  })
  .put('/profil/mot-de-passe', requireAuth, async (c) => {
    const input = parseChangePassword(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Mot de passe actuel et nouveau mot de passe requis.',
      );
    if (input.newPassword.length < MIN_PASSWORD_LENGTH)
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`,
      );

    const userId = c.get('session').userId;
    const existing = await new UserRepository(c.env.DB).findById(userId);
    if (!existing || !hasAccess(existing)) return rejectOrphanedSession(c);
    if (!(await verifyPassword(input.currentPassword, existing.password)))
      return error(
        c,
        403,
        AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD,
        'Mot de passe actuel incorrect.',
      );

    await new ProfileRepository(c.env.DB).setPassword(
      userId,
      await hashPassword(input.newPassword),
    );
    // `setPassword` bumped the session generation: every session issued
    // before is now rejected, this one included. Rotate it: a fresh session
    // (new generation) replaces the current one.
    const users = new UserRepository(c.env.DB);
    const fresh = await users.findById(userId);
    if (!fresh || !hasAccess(fresh)) return rejectOrphanedSession(c);
    // `requireAuth` guarantees a valid cookie, hence a session id.
    const oldSessionId = await readSessionCookie(c);
    await setSessionCookie(c, await createSession(c.env.SESSIONS, fresh));
    if (oldSessionId) await destroySession(c.env.SESSIONS, oldSessionId);
    return c.body(null, 204);
  });
