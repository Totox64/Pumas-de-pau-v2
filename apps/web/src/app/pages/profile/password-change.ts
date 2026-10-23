import { Component, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { MatSnackBar } from '@angular/material/snack-bar';
import { AUTH_ERROR_CODES, MIN_PASSWORD_LENGTH } from '@pumas/shared-contracts';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { ProfileService } from '../../core/profile/profile.service';
import { flagField } from './server-refusal';

/** Group validator: the confirmation must equal the new password. */
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const newPassword = group.get('newPassword')?.value as string;
  const confirmation = group.get('confirmation')?.value as string;
  return newPassword === confirmation ? null : { mismatch: true };
}

/**
 * "Mot de passe" block of the profile page (spec §3.4, design screen 04): its
 * own form and button, independent from the profile save. A successful change
 * revokes the account's other sessions server side; the current one stays
 * signed in. A wrong current password is reported on its field; success is a
 * non-blocking snack bar.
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
  private readonly snackBar = inject(MatSnackBar);
  private readonly auth = inject(AuthService);

  /** Needed to clear the `submitted` flag, which `FormGroup.reset()` keeps. */
  private readonly formDirective = viewChild.required(FormGroupDirective);

  protected readonly minPasswordLength = MIN_PASSWORD_LENGTH;
  protected readonly saving = signal(false);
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

  constructor() {
    // The message describes the refused attempt: any edit dismisses it.
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.error.set(null));
  }

  protected submit(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const { currentPassword, newPassword } = this.form.getRawValue();
    // The server rotates the session once the password is written: a 401 of
    // a request already in flight (old cookie) must be ignored even if it
    // lands before the 204. This request carries the new mark, so its own 401
    // still clears. Marked again on the 204 for the 401s of requests sent
    // meanwhile that land after it (a narrower window remains, DT-048).
    this.auth.sessionRenewed();
    this.profileService
      .changePassword({ currentPassword, newPassword })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.auth.sessionRenewed();
          this.formDirective().resetForm();
          this.snackBar.open(
            'Mot de passe changé. Vos autres appareils ont été déconnectés.',
            undefined,
            { duration: 5000 },
          );
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.showError(err);
        },
      });
  }

  private showError(err: unknown): void {
    if (isUnauthorized(err)) {
      // Session loss is handled by the global interceptor.
      return;
    }
    if (apiErrorCode(err) === AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD) {
      flagField(this.form.controls.currentPassword, 'incorrect');
    } else {
      this.error.set('Enregistrement impossible, réessayez plus tard.');
    }
  }
}
