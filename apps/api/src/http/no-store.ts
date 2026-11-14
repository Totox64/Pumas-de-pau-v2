import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../bindings';

/**
 * Marks every response of the routes it covers as `no-store`. The header is
 * set after `next()` so that it also reaches responses built outside
 * `c.json` and errors raised by guards registered after this middleware.
 */
export const noStore: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  c.res.headers.set('cache-control', 'no-store');
};
