/**
 * Public registration contract: HelloAsso membership forms relayed by the
 * Worker (DT-055). Club documents served from R2: see `public-documents.ts`
 * (DT-056).
 */

export interface PublicRegistrationFormDto {
  /** HelloAsso formSlug. */
  readonly slug: string;
  readonly title: string;
  /** Form page on helloasso.com. */
  readonly url: string;
  /** Iframe source. */
  readonly widgetUrl: string;
  /** ISO 8601 UTC, HelloAsso saleEndDate only. */
  readonly salesEndAt?: string;
}

export type PublicRegistrationDto =
  | {
      readonly status: 'open';
      readonly forms: readonly PublicRegistrationFormDto[];
    }
  | { readonly status: 'closed' };

export const REGISTRATION_ERROR_CODES = {
  /** 503 */
  NOT_CONFIGURED: 'REGISTRATION_NOT_CONFIGURED',
  /** 502, HelloAsso or KV */
  UPSTREAM_UNAVAILABLE: 'REGISTRATION_UPSTREAM_UNAVAILABLE',
  /** 404 */
  DOCUMENT_NOT_FOUND: 'REGISTRATION_DOCUMENT_NOT_FOUND',
  /** 502, R2 */
  STORAGE_UNAVAILABLE: 'REGISTRATION_STORAGE_UNAVAILABLE',
  /** 413 */
  DOCUMENT_TOO_LARGE: 'REGISTRATION_DOCUMENT_TOO_LARGE',
  /** 400 */
  DOCUMENT_TYPE_REJECTED: 'REGISTRATION_DOCUMENT_TYPE_REJECTED',
  /** 400 */
  DOCUMENT_CONTENT_REJECTED: 'REGISTRATION_DOCUMENT_CONTENT_REJECTED',
  /** 400 (413 si le corps dépasse la limite) */
  DOCUMENT_NAME_INVALID: 'REGISTRATION_DOCUMENT_NAME_INVALID',
  /** 409 */
  DOCUMENT_NAME_TAKEN: 'REGISTRATION_DOCUMENT_NAME_TAKEN',
  /** 409 */
  DOCUMENT_LIMIT_REACHED: 'REGISTRATION_DOCUMENT_LIMIT_REACHED',
} as const;
export type RegistrationErrorCode =
  (typeof REGISTRATION_ERROR_CODES)[keyof typeof REGISTRATION_ERROR_CODES];
