import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/**
 * Clickable email address (`mailto:` link): `mail` icon then the address,
 * wrapped anywhere rather than overflowing; 44 px touch target.
 */
@Component({
  selector: 'app-email-link',
  imports: [MatIcon],
  template: `<a class="email-link" [href]="'mailto:' + email()"
    ><mat-icon aria-hidden="true">mail</mat-icon>{{ email() }}</a
  >`,
  styles: `
    :host {
      min-width: 0;
      max-width: 100%;
    }

    .email-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      max-width: 100%;
      min-height: 44px;
      font-size: 14.5px;
      font-weight: 500;
      overflow-wrap: anywhere;
      color: var(--pumas-gold-text);
      text-decoration: none;
    }

    .email-link:hover {
      color: var(--ink);
      text-decoration: underline;
    }

    .email-link:focus-visible {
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
export class EmailLink {
  readonly email = input.required<string>();
}
