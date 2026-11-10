// Typed model of the legal documents rendered by `LegalPage`. The block
// model is shared with the other text pages.
import {
  ContentBlock,
  ContentSection,
} from '../../shared/content/content-model';

export { PLACEHOLDER_PREFIX } from '../../shared/content/content-model';
export type { Segment } from '../../shared/content/content-model';

export type LegalBlock = ContentBlock;
export type LegalSection = ContentSection;

export interface LegalDocument {
  readonly heading: string;
  readonly updatedOn: string;
  readonly sections: readonly LegalSection[];
}
