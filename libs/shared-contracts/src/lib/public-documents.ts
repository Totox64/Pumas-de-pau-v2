/**
 * Public documents contract: files the club drops under an R2 prefix,
 * listed and served by the Worker (DT-056).
 */

export const PUBLIC_DOCUMENT_EXTENSIONS = [
  'pdf',
  'zip',
  'docx',
  'odt',
] as const;
export type PublicDocumentExtension =
  (typeof PUBLIC_DOCUMENT_EXTENSIONS)[number];
export const PUBLIC_DOCUMENTS_MAX = 20;

export interface PublicDocumentDto {
  readonly fileName: string;
  readonly label: string;
  readonly extension: PublicDocumentExtension;
  readonly sizeBytes: number;
}

export interface PublicDocumentsResponse {
  readonly documents: readonly PublicDocumentDto[];
}

export const PUBLIC_DOCUMENT_MAX_BYTES = 50_000_000;
export const PUBLIC_DOCUMENT_LABEL_MAX = 100;
export const PARTNERSHIP_DOCUMENTS_MAX = 1;

export interface DocumentResponse {
  readonly document: PublicDocumentDto;
}

/** True when the text holds a control character (below 0x20, or DEL 0x7f). */
export function hasControlCharacter(text: string): boolean {
  return [...text].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

/** Trimmed label, or null: empty, over 100 chars, `/`, `\`, control char, leading dot. */
export function normalizeDocumentLabel(raw: string): string | null {
  const label = raw.trim();
  if (label.length === 0 || label.length > PUBLIC_DOCUMENT_LABEL_MAX) {
    return null;
  }
  if (label.startsWith('.') || /[/\\]/.test(label)) return null;
  return hasControlCharacter(label) ? null : label;
}

/** Lower-cased admitted extension of a file name, or null. */
export function documentExtensionOf(
  fileName: string,
): PublicDocumentExtension | null {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return null;
  const extension = fileName.slice(dot + 1).toLowerCase();
  return (PUBLIC_DOCUMENT_EXTENSIONS as readonly string[]).includes(extension)
    ? (extension as PublicDocumentExtension)
    : null;
}

/** `289 ko`, then `1,5 Mo` from 1000 ko up. */
export function formatFileSize(bytes: number): string {
  const kilobytes = Math.max(1, Math.round(bytes / 1000));
  return kilobytes >= 1000
    ? `${(bytes / 1_000_000).toFixed(1).replace('.', ',')} Mo`
    : `${kilobytes} ko`;
}

/**
 * "PDF · 289 ko", "ZIP · 1,5 Mo"; 1 ko = 1 000 octets, never below 1 ko.
 * Any file type: a site document, or a partner logo in the club.
 */
export function documentMeta(document: {
  readonly extension: string;
  readonly sizeBytes: number;
}): string {
  const type = document.extension.toUpperCase();
  return `${type} · ${formatFileSize(document.sizeBytes)}`;
}

export const DOCUMENT_ERROR_KINDS = [
  'DOCUMENT_NOT_FOUND',
  'STORAGE_UNAVAILABLE',
  'DOCUMENT_TOO_LARGE',
  'DOCUMENT_TYPE_REJECTED',
  'DOCUMENT_CONTENT_REJECTED',
  'DOCUMENT_NAME_INVALID',
  'DOCUMENT_NAME_TAKEN',
  'DOCUMENT_LIMIT_REACHED',
] as const;
export type DocumentErrorKind = (typeof DOCUMENT_ERROR_KINDS)[number];

/** 'REGISTRATION_DOCUMENT_NAME_TAKEN' -> 'DOCUMENT_NAME_TAKEN'; null for any other code. */
export function documentErrorKind(
  code: string | undefined,
): DocumentErrorKind | null {
  const kind = code?.replace(/^(REGISTRATION|PARTNERSHIP)_/, '');
  return (DOCUMENT_ERROR_KINDS as readonly string[]).includes(kind ?? '')
    ? (kind as DocumentErrorKind)
    : null;
}
