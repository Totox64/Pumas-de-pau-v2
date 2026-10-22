import type { AbstractControl } from '@angular/forms';

/**
 * Marks a field refused by the server: shown in error at once, and invalid
 * (its submit button inactive) until edited, when its validators run again.
 */
export function flagField(control: AbstractControl, error: string): void {
  control.setErrors({ [error]: true });
  control.markAsTouched();
}
