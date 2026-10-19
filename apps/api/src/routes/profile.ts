import { Hono } from 'hono';
import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import type { ProfileResponse } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { destroySession } from '../auth/session';
import { clearSessionCookie, readSessionCookie } from '../auth/cookies';
import { requireAuth } from '../middleware/auth';
import { loadProfile } from '../profile/profile-projection';

/**
 * Self-service profile ("Mon profil"). The account is always the session's
 * (`session.userId`), never an id parameter (DT-006).
 */
export const profileRoute = new Hono<AppEnv>().get(
  '/profil',
  requireAuth,
  async (c) => {
    const profile = await loadProfile(c.env, c.get('session').userId);
    if (!profile) {
      // Valid session but the account is gone: orphaned session, 401.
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
    return c.json<ProfileResponse>({ profile }, 200);
  },
);
