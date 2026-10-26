import { DEFAULT_SITE_DATA } from '../../shared/site-data';

// Typed model of the legal documents rendered by `LegalPage`.

export type Segment = string | { readonly placeholder: string };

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

/** The club e-mail as written in the footer, or a placeholder when unknown. */
export function clubEmailSegment(email?: string): Segment {
  return email ?? { placeholder: 'e-mail du club' };
}

export const CLUB_EMAIL: Segment = clubEmailSegment(DEFAULT_SITE_DATA.email);
