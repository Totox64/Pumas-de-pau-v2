import { Hono } from 'hono';
import { PARTNERSHIP_ERROR_CODES } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { publicDocumentsRoutes } from '../public-documents/routes';
import { PARTNERSHIP_DOCUMENTS } from '../public-documents/sources';

/**
 * Public partnership documents (`GET /public/partnership/documents[/:fileName]`,
 * DT-056). **Public**: blank files dropped in R2 by the club office, no
 * personal data.
 */
export const publicPartnershipRoute = new Hono<AppEnv>().route(
  '/',
  publicDocumentsRoutes({
    path: '/public/partnership/documents',
    source: PARTNERSHIP_DOCUMENTS,
    notFoundCode: PARTNERSHIP_ERROR_CODES.DOCUMENT_NOT_FOUND,
    storageUnavailableCode: PARTNERSHIP_ERROR_CODES.STORAGE_UNAVAILABLE,
  }),
);
