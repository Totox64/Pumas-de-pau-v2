import type { AbstractControl, ValidationErrors } from '@angular/forms';

/** Group validator: the confirmation must equal the new password. */
export function passwordsMatch(
  group: AbstractControl,
): ValidationErrors | null {
  const newPassword = group.get('newPassword')?.value as string;
  const confirmation = group.get('confirmation')?.value as string;
  return newPassword === confirmation ? null : { mismatch: true };
}
