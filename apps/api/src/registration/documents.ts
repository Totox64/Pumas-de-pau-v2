import {
  REGISTRATION_DOCUMENT_EXTENSIONS,
  REGISTRATION_DOCUMENTS_MAX,
  type PublicRegistrationDocumentDto,
  type RegistrationDocumentExtension,
} from '@pumas/shared-contracts';
import type { EdgeCache } from '../http/edge-cache';

/**
 * Registration documents (DT-055): files the club drops under the
 * `registration/` prefix of the R2 bucket `MEDIA`, listed and served
 * publicly. The file name is the only identifier; the label is the name
 * without its extension, as is.
 *
 * The listing outcome is kept in the edge cache like the social feed: a
 * success `REGISTRATION_DOCUMENTS_CACHE_TTL_SECONDS`, a failure
 * `REGISTRATION_DOCUMENTS_FAILURE_TTL_SECONDS`; an unreadable cache is
 * treated as absent.
 */

export const REGISTRATION_DOCUMENTS_PREFIX = 'registration/';
export const REGISTRATION_DOCUMENTS_CACHE_TTL_SECONDS = 300;
export const REGISTRATION_DOCUMENTS_FAILURE_TTL_SECONDS = 60;
/** Browser window for the list (the edge entry may already be older). */
export const REGISTRATION_DOCUMENTS_BROWSER_TTL_SECONDS = 60;
/** Browser window for one file. */
export const REGISTRATION_DOCUMENT_BROWSER_TTL_SECONDS = 300;

const LIST_LIMIT = 1000;

const CONTENT_TYPES: Record<RegistrationDocumentExtension, string> = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
};

/** Cache key under the request's origin, outside any real route. */
export function documentsCacheKey(origin: string): string {
  return `${origin}/__cache/registration/documents/v1`;
}

/** `null`: path separator, no label, or extension not admitted. */
export function parseDocumentFileName(
  fileName: string,
): { label: string; extension: RegistrationDocumentExtension } | null {
  if (fileName.includes('/') || fileName.includes('\\')) return null;
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return null;
  const extension = fileName.slice(dot + 1).toLowerCase();
  if (!isExtension(extension)) return null;
  return { label: fileName.slice(0, dot), extension };
}

function isExtension(value: string): value is RegistrationDocumentExtension {
  return (REGISTRATION_DOCUMENT_EXTENSIONS as readonly string[]).includes(
    value,
  );
}

export function documentContentType(
  extension: RegistrationDocumentExtension,
): string {
  return CONTENT_TYPES[extension];
}

/**
 * `attachment` header: an ASCII fallback name (non printable-ASCII, `"` and
 * `\` replaced by `_`) plus the exact name in `filename*`.
 */
export function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export type DocumentsResult =
  | {
      readonly kind: 'ok';
      readonly documents: readonly PublicRegistrationDocumentDto[];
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
      documents: outcome.documents as PublicRegistrationDocumentDto[],
    };
  }
  return null;
}

async function readCache(cache: EdgeCache): Promise<DocumentsResult | null> {
  try {
    const hit = await cache.store.match(cache.key);
    if (hit === undefined) return null;
    const outcome = parseOutcome(await hit.text());
    if (outcome === null) {
      console.error('registration documents: cache invalide, ignoré');
    }
    return outcome;
  } catch (cause) {
    console.error('registration documents: cache illisible', cause);
    return null;
  }
}

async function writeCache(
  cache: EdgeCache,
  outcome: DocumentsResult,
): Promise<void> {
  const ttl =
    outcome.kind === 'ok'
      ? REGISTRATION_DOCUMENTS_CACHE_TTL_SECONDS
      : REGISTRATION_DOCUMENTS_FAILURE_TTL_SECONDS;
  try {
    await cache.store.put(
      cache.key,
      new Response(JSON.stringify(outcome), {
        headers: {
          'content-type': 'application/json',
          'cache-control': `max-age=${ttl}`,
        },
      }),
    );
  } catch (cause) {
    console.error('registration documents: cache non écrit', cause);
  }
}

async function readBucket(bucket: R2Bucket): Promise<DocumentsResult> {
  try {
    const listing = await bucket.list({
      prefix: REGISTRATION_DOCUMENTS_PREFIX,
      limit: LIST_LIMIT,
    });
    const documents: PublicRegistrationDocumentDto[] = [];
    for (const object of listing.objects) {
      const fileName = object.key.slice(REGISTRATION_DOCUMENTS_PREFIX.length);
      const parsed = parseDocumentFileName(fileName);
      if (parsed === null) continue;
      documents.push({
        fileName,
        label: parsed.label,
        extension: parsed.extension,
        sizeBytes: object.size,
      });
    }
    documents.sort((a, b) =>
      a.label.localeCompare(b.label, 'fr', { numeric: true }),
    );
    return {
      kind: 'ok',
      documents: documents.slice(0, REGISTRATION_DOCUMENTS_MAX),
    };
  } catch (cause) {
    console.error('registration documents: lecture R2 en échec', cause);
    return { kind: 'unavailable' };
  }
}

/** The admitted documents under the prefix; outcome cached briefly. */
export async function listRegistrationDocuments(
  bucket: R2Bucket,
  cache: EdgeCache | null,
): Promise<DocumentsResult> {
  const cached = cache === null ? null : await readCache(cache);
  if (cached !== null) return cached;
  const outcome = await readBucket(bucket);
  if (cache !== null) await writeCache(cache, outcome);
  return outcome;
}

/** null when the name is refused or the object is missing; throws when R2 fails. */
export async function openRegistrationDocument(
  bucket: R2Bucket,
  fileName: string,
): Promise<R2ObjectBody | null> {
  if (parseDocumentFileName(fileName) === null) return null;
  return bucket.get(`${REGISTRATION_DOCUMENTS_PREFIX}${fileName}`);
}
