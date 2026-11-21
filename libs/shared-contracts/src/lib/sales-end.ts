import { formatDayPhrase } from './calendar';
import { clubToday } from './club-time';

/**
 * Last club day still open before a sales end, for use inside a sentence:
 * "dimanche 29 novembre 2026", "lundi 1er février 2027". An end at midnight
 * sharp (club time) gives the day before. `RangeError` on an unreadable date.
 */
export function lastOpenDayPhrase(salesEndAt: string): string {
  const end = Date.parse(salesEndAt);
  if (Number.isNaN(end)) throw new RangeError('unreadable sales end');
  return formatDayPhrase(clubToday(new Date(end - 1)));
}
