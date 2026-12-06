import { Component, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { AUTH_ERROR_CODES, MIN_PASSWORD_LENGTH } from '@pumas/shared-contracts';
import { apiErrorCode, isUnauthorized } from '../../core/http/api-error';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { AuthService } from '../../core/auth/auth.service';
import { passwordsMatch } from '../../core/auth/passwords-match.validator';
import { ProfileService } from '../../core/profile/profile.service';
import { PasswordField } from '../../shared/password-field/password-field';
import { flagField } from './server-refusal';

/**
 * "Mot de passe" block of the profile page (spec §3.4, design screen 04): its
 * own form and button, independent from the profile save. A successful change
 * revokes the account's other sessions server side; the current one stays
 * signed in. A wrong current password is reported on its field; success is a
 * non-blocking snack bar.
 */
@Component({
  selector: 'app-password-change',
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, PasswordField],
  templateUrl: './password-change.html',
  styleUrl: './password-change.scss',
})
export class PasswordChange {
  private readonly profileService = inject(ProfileService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly snack = inject(SnackService);
  private readonly auth = inject(AuthService);

  /** Needed to clear the `submitted` flag, which `FormGroup.reset()` keeps. */
  private readonly formDirective = viewChild.required(FormGroupDirective);

  protected readonly minLengthMessage = `Au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  protected readonly currentPasswordErrors = {
    incorrect: 'Mot de passe actuel incorrect.',
    required: 'Le mot de passe actuel est requis.',
  };
  protected readonly newPasswordErrors = {
    required: 'Le nouveau mot de passe est requis.',
    minlength: this.minLengthMessage,
  };
  protected readonly confirmationErrors = {
    required: 'La confirmation est requise.',
  };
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
          this.snack.show({
            kind: 'success',
            message:
              'Mot de passe changé. Vos autres appareils ont été déconnectés.',
            duration: 5000,
          });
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
