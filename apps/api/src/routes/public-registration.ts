import { Hono, type Context } from 'hono';
import {
  REGISTRATION_ERROR_CODES,
  type PublicRegistrationDocumentsResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { openEdgeCache } from '../http/edge-cache';
import { error } from '../http/responses';
import {
  contentDisposition,
  documentContentType,
  documentsCacheKey,
  listRegistrationDocuments,
  openRegistrationDocument,
  parseDocumentFileName,
  REGISTRATION_DOCUMENT_BROWSER_TTL_SECONDS,
  REGISTRATION_DOCUMENTS_BROWSER_TTL_SECONDS,
} from '../registration/documents';
import {
  loadRegistration,
  REGISTRATION_BROWSER_TTL_SECONDS,
} from '../registration/forms';

/**
 * Public registration relay (`GET /public/registration`, DT-054): the open
 * HelloAsso membership forms, read server side and cached in KV. **Public**:
 * it relays what the club already publishes on HelloAsso and handles no
 * personal data. It also lists and serves the registration documents kept
 * in R2 (DT-055).
 */
export const publicRegistrationRoute = new Hono<AppEnv>()
  .get('/public/registration', async (c) => {
    const result = await loadRegistration(c.env);
    switch (result.kind) {
      case 'not-configured':
        return error(
          c,
          503,
          REGISTRATION_ERROR_CODES.NOT_CONFIGURED,
          'Les inscriptions ne sont pas configurées.',
        );
      case 'unavailable':
        return error(
          c,
          502,
          REGISTRATION_ERROR_CODES.UPSTREAM_UNAVAILABLE,
          'HelloAsso ne répond pas, réessayez plus tard.',
        );
      case 'ok':
        c.header(
          'cache-control',
          `public, max-age=${REGISTRATION_BROWSER_TTL_SECONDS}`,
        );
        return c.json(result.body);
    }
  })
  .get('/public/registration/documents', async (c) => {
    const result = await listRegistrationDocuments(
      c.env.MEDIA,
      openEdgeCache(c.req.url, documentsCacheKey),
    );
    if (result.kind === 'unavailable') return storageUnavailable(c);
    const body: PublicRegistrationDocumentsResponse = {
      documents: result.documents,
    };
    c.header(
      'cache-control',
      `public, max-age=${REGISTRATION_DOCUMENTS_BROWSER_TTL_SECONDS}`,
    );
    return c.json(body);
  })
  .get('/public/registration/documents/:fileName', async (c) => {
    // Hono percent-decodes the segment: the name is checked as decoded text
    // (separators refused) before it ever becomes an R2 key.
    const fileName = c.req.param('fileName');
    const parsed = parseDocumentFileName(fileName);
    let object: R2ObjectBody | null = null;
    try {
      object = await openRegistrationDocument(c.env.MEDIA, fileName);
    } catch (cause) {
      console.error('registration documents: lecture R2 en échec', cause);
      return storageUnavailable(c);
    }
    if (object === null || parsed === null) {
      return error(
        c,
        404,
        REGISTRATION_ERROR_CODES.DOCUMENT_NOT_FOUND,
        'Document introuvable.',
      );
    }
    return new Response(object.body, {
      headers: {
        'content-type': documentContentType(parsed.extension),
        'content-disposition': contentDisposition(fileName),
        'x-content-type-options': 'nosniff',
        etag: object.httpEtag,
        'cache-control': `public, max-age=${REGISTRATION_DOCUMENT_BROWSER_TTL_SECONDS}`,
      },
    });
  });

function storageUnavailable(c: Context): Response {
  return error(
    c,
    502,
    REGISTRATION_ERROR_CODES.STORAGE_UNAVAILABLE,
    'Les documents sont indisponibles, réessayez plus tard.',
  );
}
