import { Hono, type Context } from 'hono';
import type {
  PartnershipErrorCode,
  PublicDocumentsResponse,
  RegistrationErrorCode,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { openEdgeCache } from '../http/edge-cache';
import { error } from '../http/responses';
import { contentDisposition } from '../http/content-disposition';
import {
  documentContentType,
  documentsCacheKey,
  documentsLabel,
  listPublicDocuments,
  openPublicDocument,
  PUBLIC_DOCUMENT_BROWSER_TTL_SECONDS,
  PUBLIC_DOCUMENTS_BROWSER_TTL_SECONDS,
} from './documents';
import type { PublicDocumentsSource } from './sources';

/** Error codes of the contracts, so a misspelt code does not compile. */
type PublicDocumentsErrorCode = RegistrationErrorCode | PartnershipErrorCode;

export interface PublicDocumentsRouteOptions {
  /** List path under `/api`, e.g. `/public/registration/documents`. */
  readonly path: string;
  readonly source: PublicDocumentsSource;
  readonly notFoundCode: PublicDocumentsErrorCode;
  readonly storageUnavailableCode: PublicDocumentsErrorCode;
}

/** `GET <path>` (list) and `GET <path>/:fileName` (download), public (DT-056). */
export function publicDocumentsRoutes(
  options: PublicDocumentsRouteOptions,
): Hono<AppEnv> {
  const { path, source, notFoundCode, storageUnavailableCode } = options;
  const storageUnavailable = (c: Context): Response =>
    error(
      c,
      502,
      storageUnavailableCode,
      'Les documents sont indisponibles, réessayez plus tard.',
    );
  return new Hono<AppEnv>()
    .get(path, async (c) => {
      const result = await listPublicDocuments(
        c.env.MEDIA,
        source,
        openEdgeCache(c.req.url, documentsCacheKey(source)),
      );
      if (result.kind === 'unavailable') return storageUnavailable(c);
      const body: PublicDocumentsResponse = { documents: result.documents };
      c.header(
        'cache-control',
        `public, max-age=${PUBLIC_DOCUMENTS_BROWSER_TTL_SECONDS}`,
      );
      return c.json(body);
    })
    .get(`${path}/:fileName`, async (c) => {
      // Hono percent-decodes the segment: the name is checked as decoded text
      // (separators refused) before it ever becomes an R2 key.
      const fileName = c.req.param('fileName');
      let opened: Awaited<ReturnType<typeof openPublicDocument>>;
      try {
        opened = await openPublicDocument(c.env.MEDIA, source, fileName);
      } catch (cause) {
        console.error(`${documentsLabel(source)}: lecture R2 en échec`, cause);
        return storageUnavailable(c);
      }
      if (opened === null) {
        return error(c, 404, notFoundCode, 'Document introuvable.');
      }
      return new Response(opened.object.body, {
        headers: {
          'content-type': documentContentType(opened.extension),
          'content-disposition': contentDisposition(fileName),
          'x-content-type-options': 'nosniff',
          etag: opened.object.httpEtag,
          'cache-control': `public, max-age=${PUBLIC_DOCUMENT_BROWSER_TTL_SECONDS}`,
        },
      });
    });
}
