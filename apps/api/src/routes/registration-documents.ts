import type { Hono } from 'hono';
import {
  PUBLIC_DOCUMENTS_MAX,
  REGISTRATION_ERROR_CODES as CODES,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { adminDocumentsRoutes } from '../public-documents/admin-routes';
import { REGISTRATION_DOCUMENTS } from '../public-documents/sources';

/** Bureau-admin management of the registration documents (DT-056). */
export const registrationDocumentsRoute: Hono<AppEnv> = adminDocumentsRoutes({
  path: '/registration/documents',
  source: REGISTRATION_DOCUMENTS,
  max: PUBLIC_DOCUMENTS_MAX,
  codes: {
    DOCUMENT_NOT_FOUND: CODES.DOCUMENT_NOT_FOUND,
    STORAGE_UNAVAILABLE: CODES.STORAGE_UNAVAILABLE,
    DOCUMENT_TOO_LARGE: CODES.DOCUMENT_TOO_LARGE,
    DOCUMENT_TYPE_REJECTED: CODES.DOCUMENT_TYPE_REJECTED,
    DOCUMENT_CONTENT_REJECTED: CODES.DOCUMENT_CONTENT_REJECTED,
    DOCUMENT_NAME_INVALID: CODES.DOCUMENT_NAME_INVALID,
    DOCUMENT_NAME_TAKEN: CODES.DOCUMENT_NAME_TAKEN,
    DOCUMENT_LIMIT_REACHED: CODES.DOCUMENT_LIMIT_REACHED,
  },
});
