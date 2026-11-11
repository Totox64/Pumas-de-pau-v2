import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import type { PublicDocumentDto } from '@pumas/shared-contracts';
import {
  PartnershipApi,
  partnershipDocumentHref,
} from '../../core/api/partnership-api';
import { DocumentLinks } from '../../shared/document-links/document-links';
import { SITE_DATA } from '../../shared/site-data';
import { PARTNER_GROUPS } from './partners.data';

/** `/partenaires`: the club's partners and how to become one. */
@Component({
  selector: 'app-partners-page',
  imports: [DocumentLinks],
  templateUrl: './partners-page.html',
  styleUrl: './partners-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartnersPage {
  protected readonly groups = inject(PARTNER_GROUPS).filter(
    (group) => group.partners.length > 0,
  );
  protected readonly email = inject(SITE_DATA).email;
  protected readonly documents = signal<readonly PublicDocumentDto[]>([]);
  protected readonly documentHref = partnershipDocumentHref;

  constructor() {
    // One call when the page opens; on failure the e-mail sentence stands alone.
    inject(PartnershipApi)
      .documents()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (response) => this.documents.set(response.documents),
        error: () => undefined,
      });
  }
}
