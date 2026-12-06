import {
  PUBLIC_DOCUMENT_EXTENSIONS,
  PUBLIC_DOCUMENT_LABEL_MAX,
  PUBLIC_DOCUMENT_MAX_BYTES,
  documentErrorKind,
  documentExtensionOf,
  documentMeta,
  hasControlCharacter,
  normalizeDocumentLabel,
  type DocumentErrorKind,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';

const TOO_LARGE = 'Ce fichier dépasse 50 Mo.';
const TYPE_REJECTED =
  'Type de fichier refusé. Formats admis : PDF, ZIP, DOCX, ODT.';
const UNAVAILABLE = 'Les documents sont indisponibles, réessayez plus tard.';

const FAILURES: Readonly<
  Record<Exclude<DocumentErrorKind, 'DOCUMENT_CONTENT_REJECTED'>, string>
> = {
  DOCUMENT_TOO_LARGE: TOO_LARGE,
  DOCUMENT_TYPE_REJECTED: TYPE_REJECTED,
  DOCUMENT_NAME_INVALID: "Ce nom n'est pas admis.",
  DOCUMENT_NAME_TAKEN: 'Un document porte déjà ce nom.',
  DOCUMENT_LIMIT_REACHED: 'Nombre maximal de documents atteint.',
  DOCUMENT_NOT_FOUND: "Ce document n'existe plus.",
  STORAGE_UNAVAILABLE: UNAVAILABLE,
};

/**
 * Message of a refused document operation, by the error kind common to the
 * registration and partnership codes. `extension` names the type of the
 * file sent (content refused); `limitMessage` is the page's own wording of
 * the limit.
 */
export function documentFailureMessage(
  err: unknown,
  context: { extension?: string; limitMessage?: string } = {},
): string {
  const kind = documentErrorKind(apiErrorCode(err));
  if (kind === null) return UNAVAILABLE;
  if (kind === 'DOCUMENT_CONTENT_REJECTED') {
    return context.extension
      ? `Ce fichier n'est pas un ${context.extension.toUpperCase()} valide.`
      : UNAVAILABLE;
  }
  if (kind === 'DOCUMENT_LIMIT_REACHED' && context.limitMessage) {
    return context.limitMessage;
  }
  return FAILURES[kind];
}

/** The API answered that the document no longer exists (deleted elsewhere). */
export function isDocumentNotFound(err: unknown): boolean {
  return documentErrorKind(apiErrorCode(err)) === 'DOCUMENT_NOT_FOUND';
}

/** Refusals after which the page's list is stale: it reloads on close. */
const STALE_KINDS: ReadonlySet<DocumentErrorKind | null> = new Set([
  'DOCUMENT_NOT_FOUND',
  'DOCUMENT_NAME_TAKEN',
  'DOCUMENT_LIMIT_REACHED',
] as const);

/**
 * The API refusal shows the list is stale: the document was deleted, or
 * others were added (the name taken, the limit reached) elsewhere.
 */
export function isDocumentListStale(err: unknown): boolean {
  return STALE_KINDS.has(documentErrorKind(apiErrorCode(err)));
}

/** Validation message of the « Nom affiché » field while typing, or null. */
export function documentLabelError(raw: string): string | null {
  if (normalizeDocumentLabel(raw) !== null) return null;
  const label = raw.trim();
  if (label.length === 0) return 'Donnez un nom au document.';
  if (label.length > PUBLIC_DOCUMENT_LABEL_MAX) {
    return `${PUBLIC_DOCUMENT_LABEL_MAX} caractères au plus.`;
  }
  if (hasControlCharacter(label)) {
    return 'Le nom ne peut pas contenir de caractère de contrôle (tabulation, retour à la ligne).';
  }
  return 'Le nom ne peut contenir ni « / » ni « \\ », ni commencer par un point.';
}

/** Refusal of a chosen file before any dialog (type, size, empty), or null. */
export function documentFileError(file: File): string | null {
  if (documentExtensionOf(file.name) === null) return TYPE_REJECTED;
  if (file.size > PUBLIC_DOCUMENT_MAX_BYTES) return TOO_LARGE;
  if (file.size === 0) return 'Ce fichier est vide.';
  return null;
}

/** File name without its extension: the display name proposed on upload. */
export function fileLabel(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/**
 * "PDF · 1,2 Mo" for a chosen file, formatted like the listed documents.
 * Only files accepted by {@link documentFileError} reach it; any other gets
 * an empty line.
 */
export function fileMeta(file: File): string {
  const extension = documentExtensionOf(file.name);
  return extension ? documentMeta({ extension, sizeBytes: file.size }) : '';
}

/** `accept` of the file pickers: the admitted extensions (DT-056). */
export const DOCUMENT_ACCEPT = PUBLIC_DOCUMENT_EXTENSIONS.map(
  (extension) => `.${extension}`,
).join(',');
