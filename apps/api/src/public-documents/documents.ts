import {
  PUBLIC_DOCUMENT_EXTENSIONS,
  PUBLIC_DOCUMENTS_MAX,
  type PublicDocumentDto,
  type PublicDocumentExtension,
} from '@pumas/shared-contracts';
import {
  readEdgeCache,
  writeEdgeCache,
  type EdgeCache,
} from '../http/edge-cache';
import type { PublicDocumentsSource } from './sources';

/**
 * Public documents (DT-056): files the club drops under a prefix of the R2
 * bucket `MEDIA` (one `PublicDocumentsSource` per prefix), listed and served
 * publicly. The file name is the only identifier; the label is the name
 * without its extension, as is.
 *
 * The listing outcome is kept in the edge cache like the social feed: a
 * success `PUBLIC_DOCUMENTS_CACHE_TTL_SECONDS`, a failure
 * `PUBLIC_DOCUMENTS_FAILURE_TTL_SECONDS`; an unreadable cache is
 * treated as absent.
 */

export const PUBLIC_DOCUMENTS_CACHE_TTL_SECONDS = 300;
export const PUBLIC_DOCUMENTS_FAILURE_TTL_SECONDS = 60;
/** Browser window for the list (the edge entry may already be older). */
export const PUBLIC_DOCUMENTS_BROWSER_TTL_SECONDS = 60;
/** Browser window for one file. */
export const PUBLIC_DOCUMENT_BROWSER_TTL_SECONDS = 300;

/** Listing page size (also the cap of the write store). */
export const LIST_LIMIT = 1000;

const CONTENT_TYPES: Record<PublicDocumentExtension, string> = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
};

/** The prefix without its trailing slash, e.g. `registration`. */
function sourceName(source: PublicDocumentsSource): string {
  return source.prefix.replace(/\/$/, '');
}

/** Cache key under the request's origin, outside any real route. */
export function documentsCacheKey(
  source: PublicDocumentsSource,
): (origin: string) => string {
  return (origin) => `${origin}/__cache/${sourceName(source)}/documents/v1`;
}

export function documentsLabel(source: PublicDocumentsSource): string {
  return `${sourceName(source)} documents`;
}

/** `null`: path separator, no label, or extension not admitted. */
export function parseDocumentFileName(
  fileName: string,
): { label: string; extension: PublicDocumentExtension } | null {
  if (fileName.includes('/') || fileName.includes('\\')) return null;
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return null;
  const extension = fileName.slice(dot + 1).toLowerCase();
  if (!isExtension(extension)) return null;
  return { label: fileName.slice(0, dot), extension };
}

function isExtension(value: string): value is PublicDocumentExtension {
  return (PUBLIC_DOCUMENT_EXTENSIONS as readonly string[]).includes(value);
}

export function documentContentType(
  extension: PublicDocumentExtension,
): string {
  return CONTENT_TYPES[extension];
}

/** RFC 8187 attr-char: `encodeURIComponent` also leaves `'()*` unescaped. */
function encodeRfc8187(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}

/**
 * `Content-Disposition` header (`attachment` unless told `inline`): an ASCII fallback name (non printable-ASCII, `"` and
 * `\` replaced by `_`) plus the exact name in `filename*`.
 */
export function contentDisposition(
  fileName: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): string {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeRfc8187(fileName)}`;
}

export type DocumentsResult =
  | {
      readonly kind: 'ok';
      readonly documents: readonly PublicDocumentDto[];
    }
  | { readonly kind: 'unavailable' };

function parseOutcome(raw: string): DocumentsResult | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const outcome = parsed as { kind?: unknown; documents?: unknown };
  if (outcome.kind === 'unavailable') return { kind: 'unavailable' };
  if (outcome.kind === 'ok' && Array.isArray(outcome.documents)) {
    return {
      kind: 'ok',
      documents: outcome.documents as PublicDocumentDto[],
    };
  }
  return null;
}

/** Admitted objects as DTOs, sorted by label (shared with the write store). */
export function admittedDocuments(
  objects: readonly { key: string; size: number }[],
  source: PublicDocumentsSource,
): PublicDocumentDto[] {
  const documents: PublicDocumentDto[] = [];
  for (const object of objects) {
    const fileName = object.key.slice(source.prefix.length);
    const parsed = parseDocumentFileName(fileName);
    if (parsed === null) continue;
    documents.push({
      fileName,
      label: parsed.label,
      extension: parsed.extension,
      sizeBytes: object.size,
    });
  }
  return documents.sort((a, b) =>
    a.label.localeCompare(b.label, 'fr', { numeric: true }),
  );
}

async function readBucket(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
): Promise<DocumentsResult> {
  try {
    const listing = await bucket.list({
      prefix: source.prefix,
      limit: LIST_LIMIT,
    });
    const documents = admittedDocuments(listing.objects, source);
    return {
      kind: 'ok',
      documents: documents.slice(0, PUBLIC_DOCUMENTS_MAX),
    };
  } catch (cause) {
    console.error(`${documentsLabel(source)}: lecture R2 en échec`, cause);
    return { kind: 'unavailable' };
  }
}

/** The admitted documents under the prefix; outcome cached briefly. */
export async function listPublicDocuments(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
  cache: EdgeCache | null,
): Promise<DocumentsResult> {
  const cached =
    cache === null
      ? null
      : await readEdgeCache(cache, parseOutcome, documentsLabel(source));
  if (cached !== null) return cached;
  const outcome = await readBucket(bucket, source);
  if (cache !== null) {
    const ttl =
      outcome.kind === 'ok'
        ? PUBLIC_DOCUMENTS_CACHE_TTL_SECONDS
        : PUBLIC_DOCUMENTS_FAILURE_TTL_SECONDS;
    await writeEdgeCache(cache, outcome, ttl, documentsLabel(source));
  }
  return outcome;
}

/** null when the name is refused or the object is missing; throws when R2 fails. */
export async function openPublicDocument(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
  fileName: string,
): Promise<{
  object: R2ObjectBody;
  extension: PublicDocumentExtension;
} | null> {
  const parsed = parseDocumentFileName(fileName);
  if (parsed === null) return null;
  const object = await bucket.get(`${source.prefix}${fileName}`);
  return object === null ? null : { object, extension: parsed.extension };
}
