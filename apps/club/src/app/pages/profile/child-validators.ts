import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { isMinorAt, validBirthDate } from '@pumas/shared-contracts';

/**
 * A minor child's birth date. UX validator; the server stays authoritative
 * (`CHILD_MUST_BE_MINOR` at creation, `MINOR_TO_ADULT_FORBIDDEN` on update).
 */
export function childBirthDateValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  if (!control.value) return null;
  if (validBirthDate(control.value) === null) return { birthDate: true };
  return isMinorAt(control.value) ? null : { adult: true };
}

/** `required` that also rejects whitespace-only input (the server trims). */
export function notBlank(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value.trim() === '' ? { required: true } : null;
}
