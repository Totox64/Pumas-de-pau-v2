// Typed model of the legal documents rendered by `LegalPage`.

// Text, a "to be completed" marker, or a value resolved from the site data
// at render time (`clubEmail`: `SiteData.email`, a marker when unknown).
export type Segment =
  string | { readonly placeholder: string } | { readonly ref: 'clubEmail' };

export type LegalBlock =
  | { readonly kind: 'paragraph'; readonly segments: readonly Segment[] }
  | { readonly kind: 'list'; readonly items: readonly string[] };

export interface LegalSection {
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly LegalBlock[];
}

export interface LegalDocument {
  readonly heading: string;
  readonly updatedOn: string;
  readonly sections: readonly LegalSection[];
}

// Rendered as `[à compléter : <placeholder>]`.
export const PLACEHOLDER_PREFIX = '[à compléter : ';
