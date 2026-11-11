import {
  clubToday,
  type PublicRegistrationDocumentDto,
} from '@pumas/shared-contracts';
import { dayPhrase } from '../../shared/event-format';

export const HELLOASSO_FRAME_DEFAULT_HEIGHT = 750;
export const HELLOASSO_FRAME_MAX_HEIGHT = 20_000;

/**
 * "Inscriptions ouvertes jusqu'au lundi 1er février 2027" (club time). The
 * announced day is the last one still open: an end at midnight sharp gives
 * the day before.
 */
export function salesEndPhrase(salesEndAt: string): string {
  const lastOpenInstant = new Date(Date.parse(salesEndAt) - 1);
  return `Inscriptions ouvertes jusqu'au ${dayPhrase(clubToday(lastOpenInstant))}`;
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

/** A widget message as an object (sent as is or as JSON), or null. */
function widgetMessage(data: unknown): Record<string, unknown> | null {
  let value = data;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * True for the widget's `scrollToTop` message, sent notably when it moves to
 * another of its pages (without reloading the iframe).
 */
export function isPageChange(data: unknown): boolean {
  return widgetMessage(data)?.['scrollToTop'] === true;
}

/** Height in px from a widget message, or null when unusable. */
export function frameHeight(data: unknown): number | null {
  const height = widgetMessage(data)?.['height'];
  if (typeof height !== 'number' || !Number.isFinite(height) || height < 1) {
    return null;
  }
  return Math.min(Math.ceil(height), HELLOASSO_FRAME_MAX_HEIGHT);
}
