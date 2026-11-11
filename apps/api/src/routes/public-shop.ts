import { Hono } from 'hono';
import { SHOP_ERROR_CODES } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { loadShop, SHOP_BROWSER_TTL_SECONDS } from '../shop/shop';

/**
 * Club shop (`GET /public/shop`, DT-057): the most recent open HelloAsso shop,
 * selected and cached server side (`shop/shop.ts`). **Public**, like the rest
 * of the showcase: it relays what the club itself publishes on HelloAsso and
 * reads no application data. Browser caching stays short (1 min) on top of
 * the KV cache; errors are never cached by the browser.
 */
export const publicShopRoute = new Hono<AppEnv>().get(
  '/public/shop',
  async (c) => {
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
        c.header(
          'cache-control',
          `public, max-age=${SHOP_BROWSER_TTL_SECONDS}`,
        );
        return c.json(result.body);
    }
  },
);
