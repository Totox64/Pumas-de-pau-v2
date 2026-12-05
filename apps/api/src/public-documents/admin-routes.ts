import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  PUBLIC_DOCUMENT_MAX_BYTES,
  type DocumentErrorKind,
  type DocumentResponse,
  type PublicDocumentsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { noStore } from '../http/no-store';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import { requireRole } from '../middleware/auth';
import { documentsLabel } from './documents';
import type { PublicDocumentsSource } from './sources';
import {
  addDocument,
  listDocuments,
  removeDocument,
  renameDocument,
  replaceDocument,
  type DocumentWriteResult,
  type UploadedDocument,
} from './store';

/**
 * One contract code per failure kind, all from the source's own code type
 * `C`: a missing code or a code of another source does not compile.
 */
export type DocumentErrorCodes<C extends string> = Readonly<
  Record<DocumentErrorKind, C>
>;

export interface AdminDocumentsRouteOptions<C extends string> {
  /** Path under `/api`, e.g. `/registration/documents`. */
  readonly path: string;
  readonly source: PublicDocumentsSource;
  readonly max: number;
  readonly codes: DocumentErrorCodes<C>;
}

/** Multipart overhead allowed on top of the file itself. */
const MULTIPART_OVERHEAD_BYTES = 16_384;

/** Largest JSON body accepted by the rename route. */
const JSON_MAX_BYTES = 4_096;

const MESSAGES: Readonly<Record<DocumentErrorKind, string>> = {
  DOCUMENT_NOT_FOUND: 'Document introuvable.',
  STORAGE_UNAVAILABLE: 'Les documents sont indisponibles, réessayez plus tard.',
  DOCUMENT_TOO_LARGE: 'Fichier trop lourd.',
  DOCUMENT_TYPE_REJECTED: 'Type de fichier refusé.',
  DOCUMENT_CONTENT_REJECTED:
    'Le contenu du fichier ne correspond pas à son type.',
  DOCUMENT_NAME_INVALID: 'Nom de document invalide.',
  DOCUMENT_NAME_TAKEN: 'Un document porte déjà ce nom.',
  DOCUMENT_LIMIT_REACHED: 'Nombre maximal de documents atteint.',
};

type Failure = Exclude<DocumentWriteResult, { kind: 'ok' }>['kind'];

const FAILURES: Readonly<
  Record<Failure, readonly [400 | 404 | 409, DocumentErrorKind]>
> = {
  'not-found': [404, 'DOCUMENT_NOT_FOUND'],
  'type-rejected': [400, 'DOCUMENT_TYPE_REJECTED'],
  'content-rejected': [400, 'DOCUMENT_CONTENT_REJECTED'],
  'name-invalid': [400, 'DOCUMENT_NAME_INVALID'],
  'name-taken': [409, 'DOCUMENT_NAME_TAKEN'],
  'limit-reached': [409, 'DOCUMENT_LIMIT_REACHED'],
};

/**
 * Bureau-admin management of the documents under one R2 prefix (DT-056):
 * list, add, rename, replace, delete. Authorization comes before any body
 * read; nothing outside the source's prefix is touched.
 */
export function adminDocumentsRoutes<C extends string>(
  options: AdminDocumentsRouteOptions<C>,
): Hono<AppEnv> {
  const { path, source, max, codes } = options;
  const admin = requireRole('bureau-admin');

  const fail = (
    c: Context,
    status: 400 | 404 | 409 | 413 | 502,
    kind: DocumentErrorKind,
  ): Response => error(c, status, codes[kind], MESSAGES[kind]);

  const failure = (c: Context, kind: Failure): Response => {
    const [status, errorKind] = FAILURES[kind];
    return fail(c, status, errorKind);
  };

  const unavailable = (c: Context, cause: unknown): Response => {
    console.error(`${documentsLabel(source)}: stockage R2 en échec`, cause);
    return fail(c, 502, 'STORAGE_UNAVAILABLE');
  };

  const limit = bodyLimit({
    maxSize: PUBLIC_DOCUMENT_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: (c) => fail(c, 413, 'DOCUMENT_TOO_LARGE'),
  });

  const jsonLimit = bodyLimit({
    maxSize: JSON_MAX_BYTES,
    onError: (c) => fail(c, 413, 'DOCUMENT_NAME_INVALID'),
  });

  const respond = (
    c: Context,
    result: DocumentWriteResult,
    status: 200 | 201,
  ): Response => {
    if (result.kind !== 'ok') return failure(c, result.kind);
    const body: DocumentResponse = { document: result.document };
    return c.json(body, status);
  };

  /**
   * The multipart fields, parsed once from the raw request: the raw body is
   * not kept beside the file (`parseBody` would cache it).
   */
  const parseMultipart = async (c: Context): Promise<FormData | null> => {
    try {
      return await c.req.formData();
    } catch {
      return null;
    }
  };

  /** The uploaded document, or a ready error response. */
  const uploadedDocumentOf = (
    c: Context,
    body: FormData,
  ): UploadedDocument | Response => {
    const files = body.getAll('file');
    const file = files[0];
    if (files.length !== 1 || !(file instanceof File)) {
      return fail(c, 400, 'DOCUMENT_CONTENT_REJECTED');
    }
    if (file.size > PUBLIC_DOCUMENT_MAX_BYTES) {
      return fail(c, 413, 'DOCUMENT_TOO_LARGE');
    }
    return { name: file.name, content: file };
  };

  return new Hono<AppEnv>()
    .use(path, noStore)
    .use(`${path}/*`, noStore)
    .get(path, admin, async (c) => {
      try {
        const body: PublicDocumentsResponse = {
          documents: await listDocuments(c.env.MEDIA, source),
        };
        return c.json(body);
      } catch (cause) {
        return unavailable(c, cause);
      }
    })
    .post(path, admin, limit, async (c) => {
      const body = await parseMultipart(c);
      if (body === null) return fail(c, 400, 'DOCUMENT_CONTENT_REJECTED');
      const file = uploadedDocumentOf(c, body);
      if (file instanceof Response) return file;
      const labels = body.getAll('label');
      const label = labels[0];
      if (labels.length !== 1 || typeof label !== 'string') {
        return fail(c, 400, 'DOCUMENT_NAME_INVALID');
      }
      try {
        return respond(
          c,
          await addDocument(c.env.MEDIA, source, { label, file, max }),
          201,
        );
      } catch (cause) {
        return unavailable(c, cause);
      }
    })
    .patch(`${path}/:fileName`, admin, jsonLimit, async (c) => {
      const body = await readJson(c);
      const label =
        typeof body === 'object' && body !== null
          ? (body as Record<string, unknown>)['label']
          : undefined;
      if (typeof label !== 'string') {
        return fail(c, 400, 'DOCUMENT_NAME_INVALID');
      }
      try {
        return respond(
          c,
          await renameDocument(
            c.env.MEDIA,
            source,
            c.req.param('fileName'),
            label,
          ),
          200,
        );
      } catch (cause) {
        return unavailable(c, cause);
      }
    })
    .put(`${path}/:fileName`, admin, limit, async (c) => {
      const body = await parseMultipart(c);
      if (body === null) return fail(c, 400, 'DOCUMENT_CONTENT_REJECTED');
      const file = uploadedDocumentOf(c, body);
      if (file instanceof Response) return file;
      try {
        return respond(
          c,
          await replaceDocument(
            c.env.MEDIA,
            source,
            c.req.param('fileName'),
            file,
          ),
          200,
        );
      } catch (cause) {
        return unavailable(c, cause);
      }
    })
    .delete(`${path}/:fileName`, admin, async (c) => {
      try {
        const removed = await removeDocument(
          c.env.MEDIA,
          source,
          c.req.param('fileName'),
        );
        return removed ? c.body(null, 204) : failure(c, 'not-found');
      } catch (cause) {
        return unavailable(c, cause);
      }
    });
}
