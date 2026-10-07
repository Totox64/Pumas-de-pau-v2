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
import { safeReturnPath } from '../../core/auth/safe-return-path';

/**
 * Écran de connexion (US-001). Formulaire réactif Material, mobile-first.
 *
 * En cas de succès, redirige vers la page demandée (`?retour=`, chemin
 * interne sûr uniquement, voir `safeReturnPath`) ou à défaut vers l'accueil
 * (`/`) — l'état de session est mis à jour par `AuthService.login` (signal
 * `currentUser`), consommé ensuite par le shell
 * et les gardes de route. En cas d'échec, affiche un message
 * **générique** (pas de détail sur la cause exacte : compte inexistant vs mot
 * de passe erroné — alignement avec la protection anti-énumération du back).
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
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly form = this.formBuilder.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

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
        void this.router.navigateByUrl(
          safeReturnPath(this.route.snapshot.queryParamMap.get('retour')),
        );
      },
      error: () => {
        this.submitting.set(false);
        this.errorMessage.set('Identifiants invalides.');
      },
    });
  }
}
