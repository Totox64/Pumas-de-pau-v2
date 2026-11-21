import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  MIN_PASSWORD_LENGTH,
  validBirthDate,
  isMinorAt,
  validEmail,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { nonEmpty } from '../http/fields';
import { runInBackground } from '../http/background-task';
import { hashPassword, verifyPassword } from '../auth/password';
import type { StoredPassword } from '../auth/password';
import {
  EmailAlreadyUsedError,
  UserRepository,
  hasAccess,
  toUserDto,
  type AccessUserRecord,
} from '../auth/users';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import { notifyBoardOfNewAccount } from '../auth/new-account-notification';
import { notifyBoardOfUnlinkedMinor } from '../auth/unlinked-minor-notification';
import { EffectiveDiplomas } from '../officials/effective-diplomas';
import { createSession, destroySession } from '../auth/session';
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from '../auth/cookies';
import { requireAuth } from '../middleware/auth';
import { rejectOrphanedSession } from '../auth/orphaned-session';
import { loadPlayerChildren } from '../evenements/scope';

/** Dummy hash used to equalise the response time when the email is unknown
 * or the account has no access (limits the timing oracle for account enumeration). */
const DUMMY_PASSWORD: StoredPassword = {
  hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  iterations: 100_000,
};

interface Credentials {
  email: string;
  password: string;
}

interface RegisterBody extends Credentials {
  firstName: string;
  lastName: string;
  birthDate: string;
}

/** Validates and normalises an `{ email, password }` body. */
function parseCredentials(body: unknown): Credentials | null {
  if (typeof body !== 'object' || body === null) return null;
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const normalised = validEmail(email);
  if (normalised === null) return null;
  return { email: normalised, password };
}

/** Validates `{ email, password, firstName, lastName, birthDate }`. */
function parseRegister(body: unknown): RegisterBody | null {
  const creds = parseCredentials(body);
  if (!creds) return null;
  const { firstName, lastName, birthDate } = body as Record<string, unknown>;
  const first = nonEmpty(firstName);
  const last = nonEmpty(lastName);
  const birth = validBirthDate(birthDate);
  if (!first || !last || !birth) return null;
  return { ...creds, firstName: first, lastName: last, birthDate: birth };
}

/**
 * Authentication endpoints (US001-BACK): registration, login, logout,
 * current profile. **In-house** auth (DT-005 revised): self-registration
 * **with identity** (`firstName`/`lastName`/`birthDate`), account created
 * **without a role**, roles then assigned by the `bureau-admin` (see
 * `routes/users.ts`). Registration notifies the `bureau-admin`s by push
 * (DF-009, `auth/new-account-notification.ts`).
 *
 * Security: passwords hashed with **PBKDF2** (DT-012), **signed cookie + KV**
 * sessions (DT-004/005), **generic** error messages (no account
 * enumeration), roles **frozen at login** in the session (reflected at the
 * next session, US-001 criterion).
 */
export const authRoute = new Hono<AppEnv>()
  .post('/auth/register', async (c) => {
    const input = parseRegister(await readJson(c));
    if (!input) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Email, mot de passe, prénom, nom et date de naissance (YYYY-MM-DD) requis.',
      );
    }
    if (input.password.length < MIN_PASSWORD_LENGTH) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`,
      );
    }

    const users = new UserRepository(c.env.DB);
    let user: AccessUserRecord;
    try {
      user = await users.create({
        email: input.email,
        password: await hashPassword(input.password),
        firstName: input.firstName,
        lastName: input.lastName,
        birthDate: input.birthDate,
      });
    } catch (err) {
      if (err instanceof EmailAlreadyUsedError) {
        return error(
          c,
          409,
          AUTH_ERROR_CODES.EMAIL_ALREADY_USED,
          'Cet email est déjà utilisé.',
        );
      }
      throw err;
    }
    // Notify the bureau-admins (DF-009): best effort, outside the response
    // path and outside the creation `try` (only creation is interpreted
    // there), never affects the 201 (the emitter never rejects).
    runInBackground(c, notifyBoardOfNewAccount(c.env));
    // A minor registering alone has no parent link yet: dedicated second
    // notification, with its own window.
    if (isMinorAt(input.birthDate)) {
      runInBackground(c, notifyBoardOfUnlinkedMinor(c.env));
    }
    // A new account holds no diploma: nothing to filter, no extra read that
    // could fail after the account was created.
    return c.json({ user: toUserDto(user, []) }, 201);
  })
  .post('/auth/login', async (c) => {
    const creds = parseCredentials(await readJson(c));
    if (!creds) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Email et mot de passe requis.',
      );
    }

    const users = new UserRepository(c.env.DB);
    const user = await users.findByEmail(creds.email);

    // Always derive a hash (even without an account) for a uniform response
    // time, so there is no account-enumeration oracle.
    const valid = await verifyPassword(
      creds.password,
      user?.password ?? DUMMY_PASSWORD,
    );
    if (!user || !hasAccess(user) || !valid) {
      return error(
        c,
        401,
        AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        'Identifiants invalides.',
      );
    }

    // Everything below runs before the session: a failure leaves no session
    // and no cookie. A successful login cancels any pending reset request and
    // link (DF-020).
    await new PasswordResetRepository(c.env.DB).clearForUser(user.id);
    const effective = await EffectiveDiplomas.load(c.env.DB);
    const sessionId = await createSession(c.env.SESSIONS, user);
    await setSessionCookie(c, sessionId);
    return c.json(
      {
        user: toUserDto(
          user,
          effective.codes(user.diplomas),
          undefined,
          (await loadPlayerChildren(c.env.DB, user.id)).length > 0,
        ),
      },
      200,
    );
  })
  .post('/auth/logout', async (c) => {
    const sessionId = await readSessionCookie(c);
    if (sessionId) await destroySession(c.env.SESSIONS, sessionId);
    clearSessionCookie(c);
    return c.body(null, 204);
  })
  .get('/auth/me', requireAuth, async (c) => {
    const session = c.get('session');
    const users = new UserRepository(c.env.DB);
    const user = await users.findById(session.userId);
    if (!user || !hasAccess(user)) return rejectOrphanedSession(c);
    // The exposed roles are the ones **in force** (frozen in the session), not
    // necessarily the current roles in the DB, consistent with "reflected at
    // the next session" (US-001 criterion).
    const effective = await EffectiveDiplomas.load(c.env.DB);
    return c.json(
      {
        user: toUserDto(
          user,
          effective.codes(user.diplomas),
          session.roles,
          (await loadPlayerChildren(c.env.DB, user.id)).length > 0,
        ),
      },
      200,
    );
  });
