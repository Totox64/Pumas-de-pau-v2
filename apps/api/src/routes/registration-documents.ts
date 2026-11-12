import type { Hono } from 'hono';
import {
  PUBLIC_DOCUMENTS_MAX,
  REGISTRATION_ERROR_CODES,
  type RegistrationErrorCode,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { adminDocumentsRoutes } from '../public-documents/admin-routes';
import { REGISTRATION_DOCUMENTS } from '../public-documents/sources';

/** Bureau-admin management of the registration documents (DT-056). */
export const registrationDocumentsRoute: Hono<AppEnv> =
  adminDocumentsRoutes<RegistrationErrorCode>({
    path: '/registration/documents',
    source: REGISTRATION_DOCUMENTS,
    max: PUBLIC_DOCUMENTS_MAX,
    // Its other codes (outside the document kinds) are ignored.
    codes: REGISTRATION_ERROR_CODES,
  });
