import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { ContactDetailsDto } from '@pumas/shared-contracts';
import { PhoneLink } from '../../shared/contact-details/phone-link';

/**
 * "Coordonnées" and "Contacts d'urgence" zones of the account dialog
 * (design screen 05 B, DF-024): read-only for the bureau, never sent by the
 * dialog's save. Effective contacts, marked "Parent" when they come from a
 * linked parent.
 */
@Component({
  selector: 'app-account-contact-details',
  imports: [MatIconModule, PhoneLink],
  templateUrl: './account-contact-details.html',
  styleUrl: './account-contact-details.scss',
})
export class AccountContactDetails {
  readonly details = input.required<ContactDetailsDto>();
}
