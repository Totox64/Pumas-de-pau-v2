import type { PublicRegistrationDocumentDto } from '@pumas/shared-contracts';
import { lastOpenDayPhrase } from '../../shared/sales-end-day';

/**
 * "Inscriptions ouvertes jusqu'au lundi 1er février 2027" (club time): the
 * last day still open.
 */
export function salesEndPhrase(salesEndAt: string): string {
  return `Inscriptions ouvertes jusqu'au ${lastOpenDayPhrase(salesEndAt)}`;
}

/** "PDF · 289 ko", "ZIP · 1,5 Mo"; 1 ko = 1 000 octets, never below 1 ko. */
export function documentMeta(document: PublicRegistrationDocumentDto): string {
  const type = document.extension.toUpperCase();
  const bytes = document.sizeBytes;
  const kilobytes = Math.max(1, Math.round(bytes / 1000));
  const size =
    kilobytes >= 1000
      ? `${(bytes / 1_000_000).toFixed(1).replace('.', ',')} Mo`
      : `${kilobytes} ko`;
  return `${type} · ${size}`;
}
