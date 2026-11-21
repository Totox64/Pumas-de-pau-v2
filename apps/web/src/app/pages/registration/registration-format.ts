import { lastOpenDayPhrase } from '@pumas/shared-contracts';

/**
 * "Inscriptions ouvertes jusqu'au lundi 1er février 2027" (club time): the
 * last day still open.
 */
export function salesEndPhrase(salesEndAt: string): string {
  return `Inscriptions ouvertes jusqu'au ${lastOpenDayPhrase(salesEndAt)}`;
}
