import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  MIN_PASSWORD_LENGTH,
  validEmail,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { runInBackground } from '../http/background-task';
import { hashPassword } from '../auth/password';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import {
  hashResetToken,
  isResetTokenShape,
} from '../auth/password-reset-token';
import { notifyBoardOfPasswordResetRequest } from '../auth/password-reset-notification';

/** Reads one field of a JSON object body (undefined for any other body). */
function field(body: unknown, name: string): unknown {
  if (typeof body !== 'object' || body === null) return undefined;
  return (body as Record<string, unknown>)[name];
}

/** Single answer for every cause of an unusable link (no oracle). */
function invalidLink(c: Context<AppEnv>): Response {
  return error(
    c,
    400,
    AUTH_ERROR_CODES.RESET_LINK_INVALID,
    'Lien de réinitialisation non valable.',
  );
}

/**
 * Public "forgotten password" endpoints (DF-020, DT-059). Responses never
 * tell a known account from an unknown one, nor the causes of an invalid
 * link; every response is `no-store`.
 */
export const passwordResetRoute = new Hono<AppEnv>()
  .use('/auth/password-reset', async (c, next) => {
    await next();
    c.res.headers.set('cache-control', 'no-store');
  })
  .use('/auth/password-reset/*', async (c, next) => {
    await next();
    c.res.headers.set('cache-control', 'no-store');
  })
  .post('/auth/password-reset/request', async (c) => {
    const rawEmail = field(await readJson(c), 'email');
    const email = typeof rawEmail === 'string' ? validEmail(rawEmail) : null;
    if (email === null) {
      return error(c, 400, AUTH_ERROR_CODES.VALIDATION_ERROR, 'Email requis.');
    }
    const recorded = await new PasswordResetRepository(c.env.DB).recordRequest(
      email,
      new Date().toISOString(),
    );
    if (recorded) {
      runInBackground(c, notifyBoardOfPasswordResetRequest(c.env));
    }
    return c.body(null, 202);
  })
  .post('/auth/password-reset/check', async (c) => {
    const token = field(await readJson(c), 'token');
    if (!isResetTokenShape(token)) return invalidLink(c);
    const link = await new PasswordResetRepository(c.env.DB).findValidLink(
      await hashResetToken(token),
      new Date().toISOString(),
    );
    if (!link) return invalidLink(c);
    return c.json({ email: link.email }, 200);
  })
  .post('/auth/password-reset', async (c) => {
    const body = await readJson(c);
    const token = field(body, 'token');
    const newPassword = field(body, 'newPassword');
    if (!isResetTokenShape(token)) return invalidLink(c);
    if (
      typeof newPassword !== 'string' ||
      newPassword.length < MIN_PASSWORD_LENGTH
    ) {
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`,
      );
    }
    const repository = new PasswordResetRepository(c.env.DB);
    const tokenHash = await hashResetToken(token);
    // Reject a wrong token before any PBKDF2 derivation is offered to it.
    if (
      !(await repository.findValidLink(tokenHash, new Date().toISOString()))
    ) {
      return invalidLink(c);
    }
    const password = await hashPassword(newPassword);
    const consumed = await repository.consumeLink(
      tokenHash,
      new Date().toISOString(),
      password,
    );
    if (!consumed) return invalidLink(c);
    return c.body(null, 204);
  });
