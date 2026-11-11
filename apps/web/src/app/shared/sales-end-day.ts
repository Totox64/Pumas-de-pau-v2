import { clubToday } from '@pumas/shared-contracts';
import { dayPhrase } from './event-format';

/**
 * Last club day still open before a sales end, for use inside a sentence:
 * "dimanche 29 novembre 2026", "lundi 1er février 2027". An end at midnight
 * sharp (club time) gives the day before. `RangeError` on an unreadable date.
 */
export function lastOpenDayPhrase(salesEndAt: string): string {
  const lastOpenInstant = new Date(Date.parse(salesEndAt) - 1);
  return dayPhrase(clubToday(lastOpenInstant));
}
