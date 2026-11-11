import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import type { PublicShop } from '@pumas/shared-contracts';
import { ShopApi } from '../../core/api/shop-api';
import { HelloAssoEmbed } from '../../shared/helloasso-embed/helloasso-embed';
import { isEmbeddableHelloAssoUrl } from '../../shared/helloasso-embed/helloasso-url';
import { SITE_DATA } from '../../shared/site-data';
import { salesEndLabel } from './sales-end';

type ShopState =
  | { kind: 'loading' }
  | {
      kind: 'open';
      shop: PublicShop;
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

/** `/boutique`: the club's current HelloAsso shop, relayed by the Worker. */
@Component({
  selector: 'app-shop-page',
  imports: [HelloAssoEmbed, MatIcon],
  templateUrl: './shop-page.html',
  styleUrl: './shop-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopPage {
  protected readonly state = signal<ShopState>({ kind: 'loading' });
  protected readonly email = inject(SITE_DATA).email;
  protected readonly notices = NOTICES;

  constructor() {
    // One call when the page opens: no refresh, no retry on failure.
    inject(ShopApi)
      .current()
      .subscribe({
        next: (dto) => {
          if (dto.status !== 'open') {
            this.state.set({ kind: 'closed' });
            return;
          }
          const { shop } = dto;
          // A refused widget would leave an empty frame under the campaign.
          if (!isEmbeddableHelloAssoUrl(shop.widgetUrl)) {
            this.state.set({ kind: 'error' });
            return;
          }
          this.state.set({
            kind: 'open',
            shop,
            salesEnd: salesEndLabel(shop.salesEndAt),
            // The iframe checks its own URL again; the link checks this one.
            linkUrl: isEmbeddableHelloAssoUrl(shop.url) ? shop.url : null,
          });
        },
        error: () => this.state.set({ kind: 'error' }),
      });
  }
}
