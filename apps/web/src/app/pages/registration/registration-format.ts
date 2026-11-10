import {
  clubToday,
  type PublicRegistrationDocumentDto,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../../core/api/api-base-url';
import { dayPhrase } from '../../shared/event-format';

export const HELLOASSO_FRAME_DEFAULT_HEIGHT = 750;
export const HELLOASSO_FRAME_MAX_HEIGHT = 20_000;

/** "Inscriptions ouvertes jusqu'au lundi 1er février 2027" (club time). */
export function salesEndPhrase(salesEndAt: string): string {
  return `Inscriptions ouvertes jusqu'au ${dayPhrase(clubToday(new Date(salesEndAt)))}`;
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

/** `/api/public/registration/documents/<encoded file name>`. */
export function documentHref(fileName: string): string {
  return `${API_BASE_URL}/public/registration/documents/${encodeURIComponent(fileName)}`;
}

/** Height in px from a widget message, or null when unusable. */
export function frameHeight(data: unknown): number | null {
  let value = data;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null) return null;
  const height = (value as { height?: unknown }).height;
  if (typeof height !== 'number' || !Number.isFinite(height) || height < 1) {
    return null;
  }
  return Math.min(Math.ceil(height), HELLOASSO_FRAME_MAX_HEIGHT);
}
