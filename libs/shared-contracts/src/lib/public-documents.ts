/**
 * Public documents contract: files the club drops under an R2 prefix,
 * listed and served by the Worker (DT-056).
 */

export const PUBLIC_DOCUMENT_EXTENSIONS = [
  'pdf',
  'zip',
  'docx',
  'odt',
] as const;
export type PublicDocumentExtension =
  (typeof PUBLIC_DOCUMENT_EXTENSIONS)[number];
export const PUBLIC_DOCUMENTS_MAX = 20;

export interface PublicDocumentDto {
  readonly fileName: string;
  readonly label: string;
  readonly extension: PublicDocumentExtension;
  readonly sizeBytes: number;
}

export interface PublicDocumentsResponse {
  readonly documents: readonly PublicDocumentDto[];
}
