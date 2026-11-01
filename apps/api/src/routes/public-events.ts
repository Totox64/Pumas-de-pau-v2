import { Hono } from 'hono';
import {
  EVENT_ERROR_CODES,
  clubNow,
  parsePublicMonth,
  publicEventsWindow,
  publicMonthWindow,
  type PublicEventsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { EventRepository } from '../evenements/events';
import { error } from '../http/responses';

const PUBLIC_EVENTS_BROWSER_TTL_SECONDS = 60;

/**
 * `GET /public/events` (DT-051, DF-014, DF-015): public events of the next
 * seven days on the showcase home page, or of a whole month with the optional
 * `month=YYYY-MM` (current club month up to 12 months ahead, else 400).
 * Public: no session, no scope. Anonymous projection (DT-006): the seven
 * `PublicEventDto` fields only, private events excluded by the query. Short
 * browser cache; no try/catch (default Hono 500).
 */
export const publicEventsRoute = new Hono<AppEnv>().get(
  '/public/events',
  async (c) => {
    const now = clubNow();
    const month = parsePublicMonth(c.req.query('month'), now.slice(0, 10));
    if (month === null) {
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Paramètre month invalide (YYYY-MM, du mois courant à +12 mois).',
      );
    }
    const { from, to } =
      month === undefined ? publicEventsWindow(now) : publicMonthWindow(month);
    const events = await new EventRepository(c.env.DB).listPublic(from, to);
    c.header(
      'cache-control',
      `public, max-age=${PUBLIC_EVENTS_BROWSER_TTL_SECONDS}`,
    );
    return c.json({ events, from, to } satisfies PublicEventsResponse, 200);
  },
);
