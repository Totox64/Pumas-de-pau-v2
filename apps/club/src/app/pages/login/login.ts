import { Component, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PushLoginTrigger } from '../../core/push/push-login-trigger';
import {
  RETURN_QUERY_PARAM,
  safeReturnPath,
} from '../../core/auth/safe-return-path';
import { Page } from '../../shared/page/page';
import { PasswordField } from '../../shared/password-field/password-field';

/**
 * Login screen (US-001). Material reactive form, mobile-first.
 *
 * On success, navigates to the requested page (`?retour=`, safe internal
 * path only, see `safeReturnPath`) or else to `/` (landing redirect). The
 * session state is updated by `AuthService.login` (`currentUser` signal),
 * then consumed by the shell and the route guards; push notifications are
 * offered on the device right before navigating (`PushLoginTrigger`). On
 * failure, shows a **generic** message (no detail on the exact cause: unknown
 * account vs wrong password, in line with the back end's anti-enumeration
 * protection).
 */
@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    Page,
    PasswordField,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly pushTrigger = inject(PushLoginTrigger);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly form = this.formBuilder.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected readonly passwordErrors = {
    required: 'Le mot de passe est requis.',
  };
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);
    const { email, password } = this.form.getRawValue();

    this.auth.login({ email, password }).subscribe({
      next: () => {
        this.submitting.set(false);
        // Before the navigation, in the login response callback (not in the
        // click): Firefox and Safari only open the native prompt within the
        // transient user-activation window that follows the click, so only
        // if the response is fast enough; otherwise (notably Safari/iOS) the
        // fallback takes over (DF-008).
        try {
          this.pushTrigger.onLoginSucceeded();
        } catch {
          // Never blocks the login.
        }
        void this.router.navigateByUrl(
          safeReturnPath(
            this.route.snapshot.queryParamMap.get(RETURN_QUERY_PARAM),
          ),
        );
      },
      error: () => {
        this.submitting.set(false);
        this.errorMessage.set('Identifiants invalides.');
      },
    });
  }
}
