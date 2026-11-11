/**
 * Public registration contract: HelloAsso membership forms relayed by the
 * Worker (DT-055) and club documents served from R2 (DT-056).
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

export const REGISTRATION_DOCUMENT_EXTENSIONS = [
  'pdf',
  'zip',
  'docx',
  'odt',
] as const;
export type RegistrationDocumentExtension =
  (typeof REGISTRATION_DOCUMENT_EXTENSIONS)[number];
export const REGISTRATION_DOCUMENTS_MAX = 20;

export interface PublicRegistrationDocumentDto {
  readonly fileName: string;
  readonly label: string;
  readonly extension: RegistrationDocumentExtension;
  readonly sizeBytes: number;
}

export interface PublicRegistrationDocumentsResponse {
  readonly documents: readonly PublicRegistrationDocumentDto[];
}

export const REGISTRATION_ERROR_CODES = {
  /** 503 */
  NOT_CONFIGURED: 'REGISTRATION_NOT_CONFIGURED',
  /** 502, HelloAsso or KV */
  UPSTREAM_UNAVAILABLE: 'REGISTRATION_UPSTREAM_UNAVAILABLE',
  /** 404 */
  DOCUMENT_NOT_FOUND: 'REGISTRATION_DOCUMENT_NOT_FOUND',
  /** 502, R2 */
  STORAGE_UNAVAILABLE: 'REGISTRATION_STORAGE_UNAVAILABLE',
} as const;
export type RegistrationErrorCode =
  (typeof REGISTRATION_ERROR_CODES)[keyof typeof REGISTRATION_ERROR_CODES];

export const HELLOASSO_HOSTS = ['www.helloasso.com', 'helloasso.com'] as const;
export const HELLOASSO_SANDBOX_HOSTS = ['www.helloasso-sandbox.com'] as const;

/** `https` and a known HelloAsso host; the sandbox host only when asked. */
export function isHelloAssoUrl(
  raw: string,
  options?: { readonly sandbox?: boolean },
): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.port !== '' || url.username !== '' || url.password !== '') {
    return false;
  }
  const hosts: readonly string[] = options?.sandbox
    ? [...HELLOASSO_HOSTS, ...HELLOASSO_SANDBOX_HOSTS]
    : HELLOASSO_HOSTS;
  return hosts.includes(url.hostname);
}
