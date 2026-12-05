import {
  documentExtensionOf,
  normalizeDocumentLabel,
  type PublicDocumentDto,
} from '@pumas/shared-contracts';
import { matchesSignature } from '../http/file-signature';
import {
  admittedDocuments,
  LIST_LIMIT,
  parseDocumentFileName,
} from './documents';
import type { PublicDocumentsSource } from './sources';

/**
 * Write side of the public documents (DT-056): every operation stays under
 * the source's prefix, reads R2 directly (no edge cache) and throws when R2
 * fails; the route turns that into a `502`.
 */

export type DocumentWriteResult =
  | { readonly kind: 'ok'; readonly document: PublicDocumentDto }
  | {
      readonly kind:
        | 'not-found'
        | 'type-rejected'
        | 'content-rejected'
        | 'name-invalid'
        | 'name-taken'
        | 'limit-reached';
    };

export interface UploadedFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** A public document as received: written to R2 as is, never copied. */
export interface UploadedDocument {
  readonly name: string;
  readonly content: Blob;
}

/** Bytes read for the signature check: enough for PDF and ZIP. */
const SIGNATURE_SNIFF_BYTES = 16;

/** Admitted documents under the prefix, sorted like the public list; uncached; throws when R2 fails. */
export async function listDocuments(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
): Promise<PublicDocumentDto[]> {
  const listing = await bucket.list({
    prefix: source.prefix,
    limit: LIST_LIMIT,
  });
  return admittedDocuments(listing.objects, source);
}

function keyOf(source: PublicDocumentsSource, fileName: string): string {
  return `${source.prefix}${fileName}`;
}

function labelKey(label: string): string {
  return label.toLocaleLowerCase('fr');
}

function isTaken(
  documents: readonly PublicDocumentDto[],
  label: string,
  exceptFileName: string | null,
): boolean {
  const wanted = labelKey(label);
  return documents.some(
    (d) => d.fileName !== exceptFileName && labelKey(d.label) === wanted,
  );
}

type Checked =
  | { readonly ok: true; readonly extension: PublicDocumentDto['extension'] }
  | { readonly ok: false; readonly kind: 'type-rejected' | 'content-rejected' };

async function checkFile(file: UploadedDocument): Promise<Checked> {
  const extension = documentExtensionOf(file.name);
  if (extension === null) return { ok: false, kind: 'type-rejected' };
  const head = new Uint8Array(
    await file.content.slice(0, SIGNATURE_SNIFF_BYTES).arrayBuffer(),
  );
  if (!matchesSignature(extension, head)) {
    return { ok: false, kind: 'content-rejected' };
  }
  return { ok: true, extension };
}

export async function addDocument(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
  input: {
    readonly label: string;
    readonly file: UploadedDocument;
    readonly max: number;
  },
): Promise<DocumentWriteResult> {
  const label = normalizeDocumentLabel(input.label);
  if (label === null) return { kind: 'name-invalid' };
  const checked = await checkFile(input.file);
  if (!checked.ok) return { kind: checked.kind };
  const documents = await listDocuments(bucket, source);
  if (documents.length >= input.max) return { kind: 'limit-reached' };
  if (isTaken(documents, label, null)) return { kind: 'name-taken' };
  const fileName = `${label}.${checked.extension}`;
  await bucket.put(keyOf(source, fileName), input.file.content);
  return {
    kind: 'ok',
    document: {
      fileName,
      label,
      extension: checked.extension,
      sizeBytes: input.file.content.size,
    },
  };
}

export async function renameDocument(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
  fileName: string,
  label: string,
): Promise<DocumentWriteResult> {
  if (parseDocumentFileName(fileName) === null) return { kind: 'not-found' };
  const documents = await listDocuments(bucket, source);
  const current = documents.find((d) => d.fileName === fileName);
  if (current === undefined) return { kind: 'not-found' };
  const next = normalizeDocumentLabel(label);
  if (next === null) return { kind: 'name-invalid' };
  if (next === current.label) return { kind: 'ok', document: current };
  if (isTaken(documents, next, fileName)) return { kind: 'name-taken' };
  const object = await bucket.get(keyOf(source, fileName));
  if (object === null) return { kind: 'not-found' };
  const newFileName = `${next}.${current.extension}`;
  await bucket.put(keyOf(source, newFileName), object.body);
  await bucket.delete(keyOf(source, fileName));
  return {
    kind: 'ok',
    document: { ...current, fileName: newFileName, label: next },
  };
}

export async function replaceDocument(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
  fileName: string,
  file: UploadedDocument,
): Promise<DocumentWriteResult> {
  const parsed = parseDocumentFileName(fileName);
  if (parsed === null) return { kind: 'not-found' };
  const checked = await checkFile(file);
  if (!checked.ok) return { kind: checked.kind };
  const documents = await listDocuments(bucket, source);
  if (!documents.some((d) => d.fileName === fileName)) {
    return { kind: 'not-found' };
  }
  const newFileName = `${parsed.label}.${checked.extension}`;
  if (
    newFileName !== fileName &&
    documents.some((d) => d.fileName === newFileName)
  ) {
    return { kind: 'name-taken' };
  }
  await bucket.put(keyOf(source, newFileName), file.content);
  if (newFileName !== fileName) await bucket.delete(keyOf(source, fileName));
  return {
    kind: 'ok',
    document: {
      fileName: newFileName,
      label: parsed.label,
      extension: checked.extension,
      sizeBytes: file.content.size,
    },
  };
}

/** false when the name is refused or the object is missing. */
export async function removeDocument(
  bucket: R2Bucket,
  source: PublicDocumentsSource,
  fileName: string,
): Promise<boolean> {
  if (parseDocumentFileName(fileName) === null) return false;
  const documents = await listDocuments(bucket, source);
  if (!documents.some((d) => d.fileName === fileName)) return false;
  await bucket.delete(keyOf(source, fileName));
  return true;
}
