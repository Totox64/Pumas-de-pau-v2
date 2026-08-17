import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';

/**
 * Longueur minimale du mot de passe — validation **UX uniquement**. L'autorité
 * réelle reste le serveur (`MIN_PASSWORD_LENGTH` dans
 * `apps/api/src/routes/auth.ts`, non exporté par `shared-contracts` à ce
 * stade). Dupliquée ici en attendant un éventuel export du contrat.
 */
const MIN_PASSWORD_LENGTH = 8;

/**
 * Écran d'inscription (US-001, auto-inscription DT-005). Formulaire réactif
 * Material, mobile-first.
 *
 * Conforme au contrat back réel : l'inscription **ne connecte pas**
 * automatiquement (pas de cookie posé par `POST /auth/register`). En cas de
 * succès, affiche un message et un lien vers `/login` — pas de redirection
 * automatique ni de second appel `login`.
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
  ],
  templateUrl: './register.html',
  styleUrl: './register.scss',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly form = this.formBuilder.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)]],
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
    const { email, password } = this.form.getRawValue();

    this.auth.register({ email, password }).subscribe({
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

  /** Message d'erreur affiché, dérivé du code d'erreur serveur quand connu. */
  private messageFor(err: unknown): string {
    const code = (
      err as { error?: { error?: { code?: string } } } | undefined
    )?.error?.error?.code;
    if (code === AUTH_ERROR_CODES.EMAIL_ALREADY_USED) {
      return 'Cet email est déjà utilisé.';
    }
    return "L'inscription a échoué. Réessayez.";
  }
}
