import { Hono } from 'hono';
import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { hashPassword, verifyPassword } from '../auth/password';
import type { StoredPassword } from '../auth/password';
import {
  EmailAlreadyUsedError,
  UserRepository,
  toUserDto,
} from '../auth/users';
import { createSession, destroySession } from '../auth/session';
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from '../auth/cookies';
import { requireAuth } from '../middleware/auth';

/**
 * Endpoints d'authentification (US001-BACK) : inscription, connexion,
 * déconnexion, profil courant. Auth **maison** (DT-005) : auto-inscription puis
 * attribution de rôle par le `bureau-admin` (cf. `routes/users.ts`).
 *
 * Sécurité : mots de passe hachés **PBKDF2** (DT-012), sessions **cookie signé +
 * KV** (DT-004/005), messages d'erreur **génériques** (pas d'énumération de
 * comptes), rôle **figé au login** dans la session (reflet à la prochaine
 * session — critère US-001).
 */
const MIN_PASSWORD_LENGTH = 8;

/** Hash factice utilisé pour égaliser le temps de réponse quand l'email est
 * inconnu (limite l'oracle temporel d'énumération de comptes). */
const DUMMY_PASSWORD: StoredPassword = {
  hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  iterations: 100_000,
};

interface Credentials {
  email: string;
  password: string;
}

/** Valide et normalise un corps `{ email, password }`. */
function parseCredentials(body: unknown): Credentials | null {
  if (typeof body !== 'object' || body === null) return null;
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const trimmed = email.trim();
  if (trimmed.length === 0 || !trimmed.includes('@')) return null;
  return { email: trimmed, password };
}

async function readJson(c: {
  req: { json: () => Promise<unknown> };
}): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

export const authRoute = new Hono<AppEnv>()
  .post('/auth/register', async (c) => {
    const creds = parseCredentials(await readJson(c));
    if (!creds) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Email et mot de passe requis.'
      );
    }
    if (creds.password.length < MIN_PASSWORD_LENGTH) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`
      );
    }

    const users = new UserRepository(c.env.DB);
    try {
      const user = await users.create({
        email: creds.email,
        password: await hashPassword(creds.password),
      });
      return c.json({ user: toUserDto(user) }, 201);
    } catch (err) {
      if (err instanceof EmailAlreadyUsedError) {
        return error(
          c,
          409,
          AUTH_ERROR_CODES.EMAIL_ALREADY_USED,
          'Cet email est déjà utilisé.'
        );
      }
      throw err;
    }
  })
  .post('/auth/login', async (c) => {
    const creds = parseCredentials(await readJson(c));
    if (!creds) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Email et mot de passe requis.'
      );
    }

    const users = new UserRepository(c.env.DB);
    const user = await users.findByEmail(creds.email);

    // Toujours dériver un hash (même sans compte) pour un temps de réponse
    // homogène → pas d'oracle d'énumération de comptes.
    const valid = await verifyPassword(
      creds.password,
      user?.password ?? DUMMY_PASSWORD
    );
    if (!user || !valid) {
      return error(
        c,
        401,
        AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        'Identifiants invalides.'
      );
    }

    const sessionId = await createSession(c.env.SESSIONS, user);
    await setSessionCookie(c, sessionId);
    return c.json({ user: toUserDto(user) }, 200);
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
    if (!user) {
      // Session valide mais compte disparu : session orpheline → 401.
      const sessionId = await readSessionCookie(c);
      if (sessionId) await destroySession(c.env.SESSIONS, sessionId);
      clearSessionCookie(c);
      return error(
        c,
        401,
        AUTH_ERROR_CODES.UNAUTHENTICATED,
        'Session expirée.'
      );
    }
    // Le rôle exposé est celui **en vigueur** (figé dans la session), pas
    // forcément le rôle courant en base — cohérent avec « reflet à la prochaine
    // session » (critère US-001).
    return c.json({ user: toUserDto(user, session.role) }, 200);
  });
