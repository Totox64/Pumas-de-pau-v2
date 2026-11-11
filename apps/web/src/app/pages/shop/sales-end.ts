import { lastOpenDayPhrase } from '../../shared/sales-end-day';

/**
 * "Commandes ouvertes jusqu'au dimanche 29 novembre 2026" (last club day
 * still open), or null without a readable sales end.
 */
export function salesEndLabel(salesEndAt: string | undefined): string | null {
  if (salesEndAt === undefined || Number.isNaN(Date.parse(salesEndAt))) {
    return null;
  }
  return `Commandes ouvertes jusqu'au ${lastOpenDayPhrase(salesEndAt)}`;
}
