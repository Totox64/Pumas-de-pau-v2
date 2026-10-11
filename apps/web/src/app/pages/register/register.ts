import { Component, inject, signal } from '@angular/core';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { AUTH_ERROR_CODES, validBirthDate } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { Page } from '../../shared/page/page';
import { apiErrorCode } from '../../core/http/api-error';

/**
 * Minimum password length — **UX validation only**. The real authority remains
 * the server (`MIN_PASSWORD_LENGTH` in `apps/api/src/routes/auth.ts`, not
 * exported by `shared-contracts` at this stage). Duplicated here pending a
 * possible export from the contract.
 */
const MIN_PASSWORD_LENGTH = 8;

/** UX validator aligned with the contract's `validBirthDate` (the back end is authoritative). */
export function birthDateValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value && validBirthDate(control.value) === null
    ? { birthDate: true }
    : null;
}

/**
 * Registration screen (identity required, DT-005/DF-001 revised).
 * Material reactive form, mobile-first.
 *
 * Matches the actual back-end contract: registration creates a **role-less
 * account** and does **not** log in automatically (`POST /auth/register` sets
 * no cookie). On success, shows a message and a link to `/login` — no
 * automatic redirect and no second `login` call.
 */
@Component({
  selector: 'app-register',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    Page,
  ],
  templateUrl: './register.html',
  styleUrl: './register.scss',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly form = this.formBuilder.group({
    firstName: ['', [Validators.required]],
    lastName: ['', [Validators.required]],
    birthDate: ['', [Validators.required, birthDateValidator]],
    email: ['', [Validators.required, Validators.email]],
    password: [
      '',
      [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)],
    ],
  });

  protected readonly minPasswordLength = MIN_PASSWORD_LENGTH;
  protected readonly submitting = signal(false);
  protected readonly succeeded = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);
    this.succeeded.set(false);
    const { firstName, lastName, birthDate, email, password } =
      this.form.getRawValue();

    this.auth
      .register({
        email,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        birthDate,
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.succeeded.set(true);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          this.errorMessage.set(this.messageFor(err));
        },
      });
  }

  /** Displayed error message, derived from the server error code when known. */
  private messageFor(err: unknown): string {
    const code = apiErrorCode(err);
    if (code === AUTH_ERROR_CODES.EMAIL_ALREADY_USED) {
      return 'Cet email est déjà utilisé.';
    }
    if (code === AUTH_ERROR_CODES.VALIDATION_ERROR) {
      return 'Vérifiez le prénom, le nom et la date de naissance.';
    }
    return "L'inscription a échoué. Réessayez.";
  }
}
