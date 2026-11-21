import { Hono } from 'hono';
import { ROLES, SHOP_ERROR_CODES } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { noStore } from '../http/no-store';
import { error } from '../http/responses';
import { requireAnyRole } from '../middleware/auth';
import { loadShop } from '../shop/shop';

/**
 * Club shop (`GET /shop`, DT-057): the most recent open HelloAsso shop,
 * selected and cached server side (`shop/shop.ts`). Reserved to accounts
 * holding any role (DF-018), like the events: `401` / `403` before any KV
 * read or HelloAsso call. Every response, guard errors included, is
 * `no-store`.
 */
export const shopRoute = new Hono<AppEnv>()
  .use('/shop', noStore)
  .get('/shop', requireAnyRole(...ROLES), async (c) => {
    const result = await loadShop(c.env);
    switch (result.kind) {
      case 'not-configured':
        return error(
          c,
          503,
          SHOP_ERROR_CODES.NOT_CONFIGURED,
          'La boutique n’est pas configurée.',
        );
      case 'unavailable':
        return error(
          c,
          502,
          SHOP_ERROR_CODES.UPSTREAM_UNAVAILABLE,
          'La boutique ne répond pas, réessayez plus tard.',
        );
      case 'ok':
        return c.json(result.body);
    }
  });
