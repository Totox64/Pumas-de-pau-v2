import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Page } from '../../shared/page/page';

/** Home page. A logged-in user **without a role** sees the "waiting for access" banner (design screen 08). */
@Component({
  selector: 'app-home',
  imports: [Page, RouterLink],
  template: `
    @if (waitingForRoles()) {
      <app-page
        width="narrow"
        kicker="Bienvenue"
        [heading]="'Bonjour ' + (auth.currentUser()?.firstName ?? '')"
      >
        <div class="home__banner" role="status">
          <strong>Votre compte attend ses accès</strong>
          <p>
            Le bureau est informé de votre inscription et doit vous attribuer un
            rôle. En attendant, vous avez accès aux informations publiques du
            club et à
            <a routerLink="/profil">votre profil</a>.
          </p>
        </div>
      </app-page>
    } @else {
      <app-page width="narrow" kicker="Pumas de Pau" heading="Accueil">
        <p pageSummary>Bienvenue sur l'application des Pumas de Pau.</p>
      </app-page>
    }
  `,
  styles: `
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
    .home__banner a {
      color: var(--pumas-gold-text);
      font-weight: 600;
      text-decoration: underline;

      &:hover {
        color: var(--ink);
      }

      &:focus-visible {
        outline: var(--focus-ring);
        outline-offset: 2px;
      }
    }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly waitingForRoles = computed(
    () => this.auth.isAuthenticated() && this.auth.roles().length === 0,
  );
}
