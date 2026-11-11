import { lastOpenDayPhrase } from '../../shared/sales-end-day';

/**
 * "Inscriptions ouvertes jusqu'au lundi 1er février 2027" (club time): the
 * last day still open.
 */
export function salesEndPhrase(salesEndAt: string): string {
  return `Inscriptions ouvertes jusqu'au ${lastOpenDayPhrase(salesEndAt)}`;
}
