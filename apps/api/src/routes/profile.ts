import { Hono } from 'hono';
import type { ProfileResponse } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { rejectOrphanedSession } from '../auth/orphaned-session';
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
    if (!profile) return rejectOrphanedSession(c);
    return c.json<ProfileResponse>({ profile }, 200);
  },
);
