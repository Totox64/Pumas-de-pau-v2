import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { formatPhone, phoneHref } from '@pumas/shared-contracts';

/**
 * Clickable phone number (`tel:` link in E.164 form): `call` icon then the
 * number grouped by two (French) or as stored; 44 px touch target.
 */
@Component({
  selector: 'app-phone-link',
  imports: [MatIcon],
  template: `<a class="phone-link" [href]="href()"
    ><mat-icon aria-hidden="true">call</mat-icon>{{ label() }}</a
  >`,
  styles: `
    .phone-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      font-size: 15px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      color: var(--pumas-gold-text);
      text-decoration: none;
    }

    .phone-link:hover {
      color: var(--ink);
      text-decoration: underline;
    }

    .phone-link:focus-visible {
      outline: var(--focus-ring);
      outline-offset: 2px;
    }

    mat-icon {
      flex: none;
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
  `,
})
export class PhoneLink {
  /** Normalized phone, as stored. */
  readonly phone = input.required<string>();

  protected readonly href = computed(() => phoneHref(this.phone()));
  protected readonly label = computed(() => formatPhone(this.phone()));
}
