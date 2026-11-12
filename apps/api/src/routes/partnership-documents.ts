import type { Hono } from 'hono';
import {
  PARTNERSHIP_DOCUMENTS_MAX,
  PARTNERSHIP_ERROR_CODES,
  type PartnershipErrorCode,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { adminDocumentsRoutes } from '../public-documents/admin-routes';
import { PARTNERSHIP_DOCUMENTS } from '../public-documents/sources';

/** Bureau-admin management of the partnership file (DT-056). */
export const partnershipDocumentsRoute: Hono<AppEnv> =
  adminDocumentsRoutes<PartnershipErrorCode>({
    path: '/partnership/documents',
    source: PARTNERSHIP_DOCUMENTS,
    max: PARTNERSHIP_DOCUMENTS_MAX,
    // Its other codes (outside the document kinds) are ignored.
    codes: PARTNERSHIP_ERROR_CODES,
  });
