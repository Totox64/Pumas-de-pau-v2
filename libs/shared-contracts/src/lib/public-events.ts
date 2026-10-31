/**
 * Contract of `GET /public/events` (DT-051, DF-014): the club's public events
 * of the week shown on the showcase home page. Anonymous projection: exactly
 * the seven fields of `PublicEventDto`, nothing else (no team id, notes,
 * meeting time, officials or private flag). Private events are never served.
 */

import { addDays } from './club-time';
import type { EventType } from './events';

/** Length of the showcase window, today included. */
export const PUBLIC_EVENTS_WINDOW_DAYS = 7;

export interface PublicEventDto {
  readonly id: string;
  readonly type: EventType;
  readonly title: string;
  readonly teamName: string;
  /** `YYYY-MM-DDTHH:mm`, club time. */
  readonly startsAt: string;
  /** `YYYY-MM-DDTHH:mm`, club time. */
  readonly endsAt: string;
  readonly location: string | null;
}

export interface PublicEventsResponse {
  readonly events: readonly PublicEventDto[];
  /** Window start, `YYYY-MM-DDTHH:mm` club time. */
  readonly from: string;
  /** Window end, `YYYY-MM-DDTHH:mm` club time. */
  readonly to: string;
}

/** From the start of today to the end of the 7th day (club time). */
export function publicEventsWindow(now: string): { from: string; to: string } {
  const today = now.slice(0, 10);
  return {
    from: `${today}T00:00`,
    to: `${addDays(today, PUBLIC_EVENTS_WINDOW_DAYS - 1)}T23:59`,
  };
}
