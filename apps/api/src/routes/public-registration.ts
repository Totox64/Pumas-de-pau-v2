import { Hono } from 'hono';
import { REGISTRATION_ERROR_CODES } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import {
  loadRegistration,
  REGISTRATION_BROWSER_TTL_SECONDS,
} from '../registration/forms';

/**
 * Public registration relay (`GET /public/registration`, DT-054): the open
 * HelloAsso membership forms, read server side and cached in KV. **Public**:
 * it relays what the club already publishes on HelloAsso and handles no
 * personal data.
 */
export const publicRegistrationRoute = new Hono<AppEnv>().get(
  '/public/registration',
  async (c) => {
    const result = await loadRegistration(c.env);
    switch (result.kind) {
      case 'not-configured':
        return error(
          c,
          503,
          REGISTRATION_ERROR_CODES.NOT_CONFIGURED,
          'Les inscriptions ne sont pas configurées.',
        );
      case 'unavailable':
        return error(
          c,
          502,
          REGISTRATION_ERROR_CODES.UPSTREAM_UNAVAILABLE,
          'HelloAsso ne répond pas, réessayez plus tard.',
        );
      case 'ok':
        c.header(
          'cache-control',
          `public, max-age=${REGISTRATION_BROWSER_TTL_SECONDS}`,
        );
        return c.json(result.body);
    }
  },
);
