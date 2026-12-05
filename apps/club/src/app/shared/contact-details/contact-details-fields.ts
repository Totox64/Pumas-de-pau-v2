import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  type AbstractControl,
  type FormGroupDirective,
  type NgForm,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  CONTACT_TEXT_MAX,
  MAX_EMERGENCY_CONTACTS,
  type EmergencyContactDto,
} from '@pumas/shared-contracts';
import {
  enteredContactGroup,
  type ContactDetailsForm,
} from './contact-details-form';
import { PhoneLink } from './phone-link';

/**
 * Errors of an "all or nothing" field (address, entered contact): shown once
 * touched or submitted, and a `required` error as soon as its group is
 * edited, so the blank fields are flagged while the first one is typed.
 */
const groupErrors: ErrorStateMatcher = {
  isErrorState: (
    control: AbstractControl | null,
    form: FormGroupDirective | NgForm | null,
  ) =>
    !!control?.invalid &&
    (control.touched ||
      !!form?.submitted ||
      (control.hasError('required') && !!control.parent?.dirty)),
};

/**
 * « Coordonnées » and « Contacts d'urgence » sections of a member's form
 * (DF-024), shared by « Mon profil » and « Compte de mon enfant ». Binds the
 * {@link ContactDetailsForm} the host built and submits; the read-only
 * contacts coming from a parent are the saved ones, so a contact added but
 * not saved does not move them.
 */
@Component({
  selector: 'app-contact-details-fields',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
    PhoneLink,
  ],
  templateUrl: './contact-details-fields.html',
  styleUrl: './contact-details-fields.scss',
  host: { '[class.contact-details--dialog]': "variant() === 'dialog'" },
})
export class ContactDetailsFields {
  private readonly fb = inject(NonNullableFormBuilder);

  readonly form = input.required<ContactDetailsForm>();
  /** Saved effective contacts coming from a parent. */
  readonly parentContacts = input<readonly EmergencyContactDto[]>([]);
  /** Parent viewing the form: their own contact reads « · vous ». */
  readonly viewerId = input<string | null>(null);
  /** `card`: sections of the profile card (h2); `dialog`: zones of a dialog (h3). */
  readonly variant = input<'card' | 'dialog'>('card');

  protected readonly maxContacts = MAX_EMERGENCY_CONTACTS;
  protected readonly textMax = CONTACT_TEXT_MAX;
  protected readonly groupErrors = groupErrors;
  protected readonly invalidPhone =
    "Numéro invalide : 10 chiffres, ou « + » et l'indicatif.";

  protected addContact(): void {
    this.form().controls.enteredContacts.push(enteredContactGroup(this.fb));
  }

  protected removeContact(index: number): void {
    this.form().controls.enteredContacts.removeAt(index);
    this.form().markAsDirty();
  }
}
