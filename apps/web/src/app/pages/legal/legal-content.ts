// Typed model of the legal documents rendered by `LegalPage`. The block
// model is shared with the other text pages.
import { ContentSection } from '../../shared/content/content-model';

export type { Segment } from '../../shared/content/content-model';

export interface LegalDocument {
  readonly heading: string;
  readonly updatedOn: string;
  readonly sections: readonly ContentSection[];
}
