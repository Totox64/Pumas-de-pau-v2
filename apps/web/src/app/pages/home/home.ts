import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

/** Home page. A logged-in user **without a role** sees the "waiting for access" banner (design screen 08). */
@Component({
  selector: 'app-home',
  template: `
    @if (waitingForRoles()) {
      <section class="home__welcome">
        <p class="home__kicker">Bienvenue</p>
        <h1>Bonjour {{ auth.currentUser()?.firstName }}</h1>
        <div class="home__banner" role="status">
          <strong>Votre compte attend ses accès</strong>
          <p>
            Le bureau est informé de votre inscription et doit vous attribuer un
            rôle. En attendant, vous avez accès aux informations publiques du
            club et à votre profil.
          </p>
        </div>
      </section>
    } @else {
      <p>Bienvenue sur l'application des Pumas de Pau.</p>
    }
  `,
  styles: `
    .home__welcome {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      max-width: 720px;
    }
    .home__kicker {
      margin: 0;
      font-family: var(--font-label);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--pumas-gold-text);
    }
    .home__banner {
      background: var(--pumas-gold-pale);
      border: 1px solid var(--pumas-gold-light);
      border-left: 3px solid var(--pumas-gold);
      border-radius: var(--radius-card);
      padding: var(--space-4) var(--space-6);
    }
    .home__banner p {
      margin: var(--space-1) 0 0;
      color: var(--grey-700);
    }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly waitingForRoles = computed(
    () => this.auth.isAuthenticated() && this.auth.roles().length === 0,
  );
}
