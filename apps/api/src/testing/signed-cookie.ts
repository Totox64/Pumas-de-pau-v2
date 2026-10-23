import { Hono } from 'hono';
import { setSignedCookie } from 'hono/cookie';
import { SESSION_COOKIE } from '../auth/cookies';

export const TEST_SESSION_SECRET = 'test-secret-please-change';

/**
 * Signed session cookie (`pumas_session=<value>`) for a KV session id, as the
 * API would set it. Replays `setSignedCookie` outside a request to extract the
 * `Set-Cookie` header.
 */
export async function signedCookieFor(
  sessionId: string,
  secret = TEST_SESSION_SECRET,
): Promise<string> {
  const app = new Hono();
  app.get('/', async (c) => {
    await setSignedCookie(c, SESSION_COOKIE, sessionId, secret);
    return c.body(null, 204);
  });
  const res = await app.request('/');
  return (res.headers.get('set-cookie') ?? '').split(';')[0];
}
