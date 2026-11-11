/**
 * Error codes of the public partnership documents routes
 * (`/api/public/partnership/documents`, DT-056).
 */
export const PARTNERSHIP_ERROR_CODES = {
  /** 404 */
  DOCUMENT_NOT_FOUND: 'PARTNERSHIP_DOCUMENT_NOT_FOUND',
  /** 502, R2 */
  STORAGE_UNAVAILABLE: 'PARTNERSHIP_STORAGE_UNAVAILABLE',
} as const;

export type PartnershipErrorCode =
  (typeof PARTNERSHIP_ERROR_CODES)[keyof typeof PARTNERSHIP_ERROR_CODES];
