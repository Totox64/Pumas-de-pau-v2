import { Hono } from 'hono';
import {
  clubNow,
  publicEventsWindow,
  type PublicEventsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { EventRepository } from '../evenements/events';

/**
 * `GET /public/events` (DT-051, DF-014): upcoming public events of the
 * showcase home page. Public: no session, no scope. Anonymous projection
 * (DT-006): the seven `PublicEventDto` fields only, private events excluded
 * by the query. Short browser cache; no try/catch (default Hono 500).
 */
export const PUBLIC_EVENTS_BROWSER_TTL_SECONDS = 60;

export const publicEventsRoute = new Hono<AppEnv>().get(
  '/public/events',
  async (c) => {
    const { from, to } = publicEventsWindow(clubNow());
    const events = await new EventRepository(c.env.DB).listPublic(from, to);
    c.header(
      'cache-control',
      `public, max-age=${PUBLIC_EVENTS_BROWSER_TTL_SECONDS}`,
    );
    return c.json({ events, from, to } satisfies PublicEventsResponse, 200);
  },
);
