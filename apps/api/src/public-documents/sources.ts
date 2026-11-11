/**
 * An R2 prefix of the bucket `MEDIA` whose documents are public (DT-056).
 */
export interface PublicDocumentsSource {
  /** R2 key prefix, trailing slash included. */
  readonly prefix: string;
  /** Edge-cache path segment and log label. */
  readonly name: string;
}

export const REGISTRATION_DOCUMENTS: PublicDocumentsSource = {
  prefix: 'registration/',
  name: 'registration',
};

export const PARTNERSHIP_DOCUMENTS: PublicDocumentsSource = {
  prefix: 'partnership/',
  name: 'partnership',
};
