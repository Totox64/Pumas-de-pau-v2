import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import type { PublicDocumentDto } from '@pumas/shared-contracts';
import { documentMeta } from './document-meta';

/** Download links of public documents, in the order received. */
@Component({
  selector: 'app-document-links',
  imports: [MatIcon],
  templateUrl: './document-links.html',
  styleUrl: './document-links.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentLinks {
  readonly documents = input.required<readonly PublicDocumentDto[]>();
  /** Download URL of a file name. */
  readonly hrefFor = input.required<(fileName: string) => string>();

  protected readonly documentMeta = documentMeta;
}
