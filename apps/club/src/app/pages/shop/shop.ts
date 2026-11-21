import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import {
  HelloAssoEmbed,
  injectHelloAssoUrlCheck,
} from '@pumas/helloasso-embed';
import type { OpenShop } from '@pumas/shared-contracts';
import { SITE_URL } from '../../core/navigation/site-url';
import { ShopService } from '../../core/shop/shop.service';
import { Page } from '../../shared/page/page';
import { salesEndLabel } from './sales-end';

type ShopState =
  | { kind: 'loading' }
  | {
      kind: 'open';
      shop: OpenShop;
      salesEnd: string | null;
      linkUrl: string | null;
    }
  | { kind: 'closed' }
  | { kind: 'error' };

interface Notice {
  readonly icon: string;
  readonly message: string;
}

const NOTICES: Readonly<Record<'closed' | 'error', Notice>> = {
  closed: { icon: 'store', message: 'La boutique est fermée pour le moment.' },
  error: {
    icon: 'error_outline',
    message: 'La boutique est indisponible pour le moment.',
  },
};

/**
 * `/boutique` (DF-018): the club's current HelloAsso shop, relayed by the
 * Worker to accounts holding any role.
 */
@Component({
  selector: 'app-shop',
  imports: [HelloAssoEmbed, MatIcon, Page],
  templateUrl: './shop.html',
  styleUrl: './shop.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shop {
  protected readonly state = signal<ShopState>({ kind: 'loading' });
  protected readonly notices = NOTICES;
  protected readonly privacyUrl = `${inject(SITE_URL)}/confidentialite`;
  private readonly isEmbeddable = injectHelloAssoUrlCheck();

  constructor() {
    // One call when the page opens: no refresh, no retry on failure.
    inject(ShopService)
      .current()
      .subscribe({
        next: (dto) => {
          if (dto.status !== 'open') {
            this.state.set({ kind: 'closed' });
            return;
          }
          const { shop } = dto;
          // A refused widget would leave an empty frame under the campaign.
          if (!this.isEmbeddable(shop.widgetUrl)) {
            this.state.set({ kind: 'error' });
            return;
          }
          this.state.set({
            kind: 'open',
            shop,
            salesEnd: salesEndLabel(shop.salesEndAt),
            // The iframe checks its own URL again; the link checks this one.
            linkUrl: this.isEmbeddable(shop.url) ? shop.url : null,
          });
        },
        error: () => this.state.set({ kind: 'error' }),
      });
  }
}
