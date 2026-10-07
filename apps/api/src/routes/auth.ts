import { Hono } from 'hono';
import { AUTH_ERROR_CODES, validBirthDate } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { programmerEnArrierePlan } from '../http/taches';
import { hashPassword, verifyPassword } from '../auth/password';
import type { StoredPassword } from '../auth/password';
import {
  EmailAlreadyUsedError,
  UserRepository,
  toUserDto,
} from '../auth/users';
import { notifierBureauNouveauCompte } from '../auth/nouveau-compte-notification';
import { createSession, destroySession } from '../auth/session';
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from '../auth/cookies';
import { requireAuth } from '../middleware/auth';

/**
 * Endpoints d'authentification (US001-BACK) : inscription, connexion,
 * déconnexion, profil courant. Auth **maison** (DT-005 révisée) :
 * auto-inscription **avec identité** (`firstName`/`lastName`/`birthDate`),
 * compte créé **sans rôle** — attribution des rôles ensuite par le
 * `bureau-admin` (cf. `routes/users.ts`). L'inscription prévient les
 * `bureau-admin` par push (DF-009, `auth/nouveau-compte-notification.ts`).
 *
 * Sécurité : mots de passe hachés **PBKDF2** (DT-012), sessions **cookie signé +
 * KV** (DT-004/005), messages d'erreur **génériques** (pas d'énumération de
 * comptes), rôles **figés au login** dans la session (reflet à la prochaine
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

interface RegisterBody extends Credentials {
  firstName: string;
  lastName: string;
  birthDate: string;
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

/** Renvoie une chaîne non vide (trim) ou `null`. */
function nonEmpty(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

/** Valide `{ email, password, firstName, lastName, birthDate }`. */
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
    let user;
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
    // Prévenir les bureau-admin (DF-009) : best effort, hors du chemin de
    // réponse et hors du `try` de création (seule la création y est
    // interprétée), jamais d'effet sur le 201 (l'émetteur ne rejette jamais).
    programmerEnArrierePlan(c, notifierBureauNouveauCompte(c.env));
    return c.json({ user: toUserDto(user) }, 201);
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

    // Toujours dériver un hash (même sans compte) pour un temps de réponse
    // homogène → pas d'oracle d'énumération de comptes.
    const valid = await verifyPassword(
      creds.password,
      user?.password ?? DUMMY_PASSWORD,
    );
    if (!user || !valid) {
      return error(
        c,
        401,
        AUTH_ERROR_CODES.INVALID_CREDENTIALS,
        'Identifiants invalides.',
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
        'Session expirée.',
      );
    }
    // Les rôles exposés sont ceux **en vigueur** (figés dans la session), pas
    // forcément les rôles courants en base — cohérent avec « reflet à la
    // prochaine session » (critère US-001).
    return c.json({ user: toUserDto(user, session.roles) }, 200);
  });
