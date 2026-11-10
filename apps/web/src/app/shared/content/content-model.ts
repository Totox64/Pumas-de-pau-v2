// Typed model of the text blocks rendered by `ContentBlocks`.

// Text, a "to be completed" marker, a value resolved from the site data at
// render time (`clubEmail`: `SiteData.email`, a marker when unknown), or an
// external link.
export type Segment =
  | string
  | { readonly placeholder: string }
  | { readonly ref: 'clubEmail' }
  | { readonly link: { readonly href: string; readonly label: string } };

export type ContentBlock =
  | { readonly kind: 'paragraph'; readonly segments: readonly Segment[] }
  | { readonly kind: 'list'; readonly items: readonly string[] };

export interface ContentSection {
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly ContentBlock[];
}

// Rendered as `[à compléter : <placeholder>]`.
export const PLACEHOLDER_PREFIX = '[à compléter : ';
