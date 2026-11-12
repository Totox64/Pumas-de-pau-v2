import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import type {
  PublicDocumentDto,
  PublicPartnerDto,
} from '@pumas/shared-contracts';
import {
  PartnershipApi,
  partnershipDocumentHref,
} from '../../core/api/partnership-api';
import { PartnersApi, partnerLogoSrc } from '../../core/api/partners-api';
import { DocumentLinks } from '../../shared/document-links/document-links';
import { SITE_DATA } from '../../shared/site-data';
import { PARTNER_GROUP_TITLES } from './partner-groups';

interface PartnerGroup {
  readonly title: string;
  readonly partners: readonly PublicPartnerDto[];
}

type PartnersState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly groups: readonly PartnerGroup[] }
  | { readonly kind: 'error' };

/** `/partenaires`: the club's partners and how to become one. */
@Component({
  selector: 'app-partners-page',
  imports: [DocumentLinks],
  templateUrl: './partners-page.html',
  styleUrl: './partners-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartnersPage {
  protected readonly state = signal<PartnersState>({ kind: 'loading' });
  protected readonly skeletonTiles = [0, 1, 2];
  protected readonly logoSrc = partnerLogoSrc;
  protected readonly email = inject(SITE_DATA).email;
  protected readonly documents = signal<readonly PublicDocumentDto[]>([]);
  protected readonly documentHref = partnershipDocumentHref;

  constructor() {
    inject(PartnersApi)
      .partners()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (response) =>
          this.state.set({
            kind: 'ready',
            groups: PARTNER_GROUP_TITLES.map(({ key, title }) => ({
              title,
              partners: response.partners.filter((p) => p.group === key),
            })).filter((group) => group.partners.length > 0),
          }),
        error: () => this.state.set({ kind: 'error' }),
      });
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
