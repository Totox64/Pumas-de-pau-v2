import { clubToday, formatDayFull } from '@pumas/shared-contracts';

/** "Commandes ouvertes jusqu'au dimanche 29 novembre 2026" (club date), or null. */
export function salesEndLabel(salesEndAt: string | undefined): string | null {
  if (salesEndAt === undefined) return null;
  const end = new Date(salesEndAt);
  if (Number.isNaN(end.getTime())) return null;
  const day = formatDayFull(clubToday(end));
  return `Commandes ouvertes jusqu'au ${day.charAt(0).toLowerCase()}${day.slice(1)}`;
}
