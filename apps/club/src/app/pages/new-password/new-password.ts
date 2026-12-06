import { Component, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AUTH_ERROR_CODES,
  MIN_PASSWORD_LENGTH,
  PASSWORD_RESET_TOKEN_QUERY_PARAM,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { passwordsMatch } from '../../core/auth/passwords-match.validator';
import { PasswordResetService } from '../../core/auth/password-reset.service';
import { apiErrorCode } from '../../core/http/api-error';
import { Page } from '../../shared/page/page';
import { PasswordField } from '../../shared/password-field/password-field';

type State = 'checking' | 'invalid' | 'check-error' | 'form' | 'done';

/**
 * "New password" page (DF-020), opened from the link handed over by the
 * board (`?jeton=`). The token is checked on opening; a link that is missing,
 * expired, used or replaced is one and the same "invalid" state. The member
 * is not signed in afterwards: the page offers the login link.
 */
@Component({
  selector: 'app-new-password',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressSpinnerModule,
    Page,
    PasswordField,
  ],
  templateUrl: './new-password.html',
  styleUrl: './new-password.scss',
})
export class NewPassword {
  private readonly passwordReset = inject(PasswordResetService);
  private readonly auth = inject(AuthService);
  private readonly formBuilder = inject(NonNullableFormBuilder);
  // Messengers may add spaces or a line break around the link.
  private readonly token = (
    inject(ActivatedRoute).snapshot.queryParamMap.get(
      PASSWORD_RESET_TOKEN_QUERY_PARAM,
    ) ?? ''
  ).trim();

  protected readonly minLengthMessage = `Au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  protected readonly newPasswordErrors = {
    required: 'Le nouveau mot de passe est requis.',
    minlength: this.minLengthMessage,
  };
  protected readonly confirmationErrors = {
    required: 'La confirmation est requise.',
  };
  protected readonly state = signal<State>('checking');
  protected readonly email = signal('');
  protected readonly submitting = signal(false);
  protected readonly submitFailed = signal(false);

  protected readonly form = this.formBuilder.group(
    {
      newPassword: [
        '',
        [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)],
      ],
      confirmation: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  constructor() {
    this.check();
  }

  protected check(): void {
    if (this.token === '') {
      this.state.set('invalid');
      return;
    }
    this.state.set('checking');
    this.passwordReset.check(this.token).subscribe({
      next: ({ email }) => {
        this.email.set(email);
        this.state.set('form');
      },
      error: (err: unknown) =>
        this.state.set(this.isInvalidLink(err) ? 'invalid' : 'check-error'),
    });
  }

  protected submit(): void {
    if (this.form.invalid || this.submitting()) return;
    this.submitting.set(true);
    this.submitFailed.set(false);
    this.passwordReset
      .reset(this.token, this.form.getRawValue().newPassword)
      .subscribe({
        next: () => {
          this.submitting.set(false);
          // The password change revokes every session of the account: drop
          // the local one so that "Se connecter" is not bounced by guestGuard.
          if (this.auth.currentUser()?.email === this.email()) {
            this.auth.clearLocalSession();
          }
          this.state.set('done');
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          if (this.isInvalidLink(err)) {
            this.state.set('invalid');
          } else {
            this.submitFailed.set(true);
          }
        },
      });
  }

  private isInvalidLink(err: unknown): boolean {
    return apiErrorCode(err) === AUTH_ERROR_CODES.RESET_LINK_INVALID;
  }
}
