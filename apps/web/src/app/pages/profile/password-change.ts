import { Component, inject, signal, viewChild } from '@angular/core';
import {
  FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AUTH_ERROR_CODES, MIN_PASSWORD_LENGTH } from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';
import { ProfileService } from '../../core/profile/profile.service';

/** Group validator: the confirmation must equal the new password. */
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const newPassword = group.get('newPassword')?.value as string;
  const confirmation = group.get('confirmation')?.value as string;
  return newPassword === confirmation ? null : { mismatch: true };
}

/**
 * "Mot de passe" block of the profile page (spec §3.4): its own form and
 * button, independent from the profile save. A successful change revokes the
 * account's other sessions server side; the current one stays signed in.
 */
@Component({
  selector: 'app-password-change',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  templateUrl: './password-change.html',
  styleUrl: './password-change.scss',
})
export class PasswordChange {
  private readonly profileService = inject(ProfileService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Needed to clear the `submitted` flag, which `FormGroup.reset()` keeps. */
  private readonly formDirective = viewChild.required(FormGroupDirective);

  protected readonly minPasswordLength = MIN_PASSWORD_LENGTH;
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: [
        '',
        [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)],
      ],
      confirmation: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  protected submit(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.saved.set(false);
    this.error.set(null);
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.profileService
      .changePassword({ currentPassword, newPassword })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.formDirective().resetForm();
          this.saved.set(true);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(this.messageFor(err));
        },
      });
  }

  private messageFor(err: unknown): string {
    return apiErrorCode(err) === AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD
      ? 'Mot de passe actuel incorrect.'
      : 'Enregistrement impossible, réessayez plus tard.';
  }
}
