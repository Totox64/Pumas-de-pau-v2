import type {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ValidationErrors,
} from '@angular/forms';
import {
  formatPhone,
  normalizePhone,
  validPostalCode,
  type ContactDetails,
  type ContactDetailsDto,
  type EmergencyContactDto,
  type EnteredContactDto,
  type PostalAddressDto,
} from '@pumas/shared-contracts';

export type AddressGroup = FormGroup<{
  street: FormControl<string>;
  postalCode: FormControl<string>;
  city: FormControl<string>;
}>;

export type EnteredContactGroup = FormGroup<{
  name: FormControl<string>;
  phone: FormControl<string>;
}>;

/** Contact group of a member, as typed (DF-024). */
export type ContactDetailsForm = FormGroup<{
  phone: FormControl<string>;
  address: AddressGroup;
  enteredContacts: FormArray<EnteredContactGroup>;
}>;

/** A filled phone that the contract's `normalizePhone` refuses (UX; the server is authoritative). */
export function phoneValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const phone = control.value.trim();
  return phone && normalizePhone(phone) === null ? { phone: true } : null;
}

/** A filled postal code that is not 5 digits. */
export function postalCodeValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const code = control.value.trim();
  return code && validPostalCode(code) === null ? { postalCode: true } : null;
}

/** Adds or removes `required` on a control, keeping its other errors. */
function toggleRequired(control: AbstractControl, missing: boolean): void {
  const errors: ValidationErrors = { ...control.errors };
  if (missing) errors['required'] = true;
  else delete errors['required'];
  control.setErrors(Object.keys(errors).length ? errors : null, {
    emitEvent: false,
  });
}

/**
 * "All or nothing" group (address, entered contact): once one field is
 * filled, each blank field gets `required` on itself, so the message lands
 * under it. The group itself carries no error.
 */
function allOrNothingValidator(group: AbstractControl): null {
  const fields = Object.values((group as FormGroup).controls);
  const anyFilled = fields.some((f) => String(f.value).trim() !== '');
  for (const field of fields) {
    toggleRequired(field, anyFilled && String(field.value).trim() === '');
  }
  return null;
}

/** An entered contact: typed one when empty, saved phone grouped by two. */
export function enteredContactGroup(
  fb: NonNullableFormBuilder,
  contact?: EnteredContactDto,
): EnteredContactGroup {
  return fb.group(
    {
      name: [contact?.name ?? ''],
      phone: [contact ? formatPhone(contact.phone) : '', phoneValidator],
    },
    { validators: allOrNothingValidator },
  );
}

/** The contact group form, filled with the saved group (phones grouped by two). */
export function contactDetailsForm(
  fb: NonNullableFormBuilder,
  saved: ContactDetails | null,
): ContactDetailsForm {
  const address = saved?.address;
  return fb.group({
    phone: [saved?.phone ? formatPhone(saved.phone) : '', phoneValidator],
    address: fb.group(
      {
        street: [address?.street ?? ''],
        postalCode: [address?.postalCode ?? '', postalCodeValidator],
        city: [address?.city ?? ''],
      },
      { validators: allOrNothingValidator },
    ),
    enteredContacts: fb.array(
      (saved?.enteredContacts ?? []).map((c) => enteredContactGroup(fb, c)),
    ),
  });
}

/** Typed phone normalized when valid, kept as typed otherwise (the server refuses it). */
function typedPhone(value: string | undefined): string {
  const phone = (value ?? '').trim();
  return normalizePhone(phone) ?? phone;
}

/**
 * The group to send, shaped as the contract's `parseContactDetails` reads
 * it: trimmed texts, blank = absent, blank contacts dropped, phones
 * normalized.
 */
export function toContactDetails(
  value: ContactDetailsForm['value'],
): ContactDetails {
  const street = (value.address?.street ?? '').trim();
  const postalCode = (value.address?.postalCode ?? '').trim();
  const city = (value.address?.city ?? '').trim();
  const phone = typedPhone(value.phone);
  return {
    phone: phone || null,
    address: street || postalCode || city ? { street, postalCode, city } : null,
    enteredContacts: (value.enteredContacts ?? [])
      .map((c) => ({ name: (c.name ?? '').trim(), phone: typedPhone(c.phone) }))
      .filter((c) => c.name || c.phone),
  };
}

function sameAddress(
  a: PostalAddressDto | null,
  b: PostalAddressDto | null,
): boolean {
  if (!a || !b) return a === b;
  return (
    a.street === b.street && a.postalCode === b.postalCode && a.city === b.city
  );
}

/** Same normalized group (e.g. typed group from {@link toContactDetails} vs saved one). */
export function sameContactDetails(
  a: ContactDetails,
  b: ContactDetails,
): boolean {
  return (
    a.phone === b.phone &&
    sameAddress(a.address, b.address) &&
    a.enteredContacts.length === b.enteredContacts.length &&
    a.enteredContacts.every(
      (c, i) =>
        c.name === b.enteredContacts[i].name &&
        c.phone === b.enteredContacts[i].phone,
    )
  );
}

/** Saved effective contacts coming from a parent (read-only in the form). */
export function parentContactsOf(
  details: ContactDetailsDto | null | undefined,
): readonly EmergencyContactDto[] {
  return details?.emergencyContacts.filter((c) => c.parentId !== null) ?? [];
}
