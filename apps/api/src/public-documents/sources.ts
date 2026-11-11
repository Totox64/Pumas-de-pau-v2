/**
 * An R2 prefix of the bucket `MEDIA` whose documents are public (DT-056).
 */
export interface PublicDocumentsSource {
  /**
   * R2 key prefix, trailing slash included. Without its slash it is also the
   * edge-cache path segment and the log label, so two sources never share a
   * cache entry.
   */
  readonly prefix: string;
}

export const REGISTRATION_DOCUMENTS: PublicDocumentsSource = {
  prefix: 'registration/',
};

export const PARTNERSHIP_DOCUMENTS: PublicDocumentsSource = {
  prefix: 'partnership/',
};
