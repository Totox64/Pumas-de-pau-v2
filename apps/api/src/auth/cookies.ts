import type { Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { AppEnv } from '../bindings';
import { SESSION_TTL_SECONDS } from './session';

/**
 * Cookie de session **signé** (HMAC via `SESSION_SECRET`) portant l'identifiant
 * de session KV. Attributs de sécurité : `HttpOnly` (inaccessible au JS, contre
 * le vol par XSS), `Secure` (HTTPS uniquement), `SameSite=Lax` (limite le CSRF
 * tout en autorisant la navigation same-site), `Path=/`, `Max-Age` aligné sur
 * le TTL de session.
 *
 * NB topologie : `SameSite=Lax` suppose front et API **same-site** (même domaine
 * racine). Une topologie cross-site imposerait `None; Secure` — à trancher au
 * déploiement réel (cf. avancement US001-BACK).
 */
export const SESSION_COOKIE = 'pumas_session';

/** Pose le cookie de session signé pour l'identifiant `sessionId`. */
export async function setSessionCookie(
  c: Context<AppEnv>,
  sessionId: string,
): Promise<void> {
  await setSignedCookie(c, SESSION_COOKIE, sessionId, c.env.SESSION_SECRET, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

/**
 * Lit et vérifie le cookie de session signé. Retourne l'identifiant de session,
 * ou `null` si le cookie est absent ou si sa signature est invalide/altérée.
 */
export async function readSessionCookie(
  c: Context<AppEnv>,
): Promise<string | null> {
  const value = await getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE);
  // getSignedCookie renvoie `false` si la signature ne correspond pas,
  // `undefined` si le cookie est absent.
  return typeof value === 'string' ? value : null;
}

/** Supprime le cookie de session (logout). */
export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}
