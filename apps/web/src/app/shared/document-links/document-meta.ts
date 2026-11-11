import type { PublicDocumentDto } from '@pumas/shared-contracts';

/** "PDF · 289 ko", "ZIP · 1,5 Mo"; 1 ko = 1 000 octets, never below 1 ko. */
export function documentMeta(document: PublicDocumentDto): string {
  const type = document.extension.toUpperCase();
  const bytes = document.sizeBytes;
  const kilobytes = Math.max(1, Math.round(bytes / 1000));
  const size =
    kilobytes >= 1000
      ? `${(bytes / 1_000_000).toFixed(1).replace('.', ',')} Mo`
      : `${kilobytes} ko`;
  return `${type} · ${size}`;
}
