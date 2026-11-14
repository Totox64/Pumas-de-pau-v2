import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Page } from '../../shared/page/page';

/**
 * "Waiting for access" page (design screen 08, DF-013): landing of a
 * logged-in account **without a role**, guarded by `awaitingAccessGuard`.
 */
@Component({
  selector: 'app-awaiting-access',
  imports: [Page, RouterLink],
  template: `
    <app-page
      width="narrow"
      kicker="Bienvenue"
      [heading]="'Bonjour ' + (auth.currentUser()?.firstName ?? '')"
    >
      <div class="awaiting-access__banner" role="status">
        <strong>Votre compte attend ses accès</strong>
        <p>
          Le bureau est informé de votre inscription et doit vous attribuer un
          rôle. En attendant, vous avez accès aux informations publiques du club
          et à
          <a routerLink="/profil">votre profil</a>.
        </p>
      </div>
    </app-page>
  `,
  styles: `
    .awaiting-access__banner {
      background: var(--pumas-gold-pale);
      border: 1px solid var(--pumas-gold-light);
      border-left: 3px solid var(--pumas-gold);
      border-radius: var(--radius-card);
      padding: var(--space-4) var(--space-6);
    }
    .awaiting-access__banner p {
      margin: var(--space-1) 0 0;
      color: var(--grey-700);
    }
    .awaiting-access__banner a {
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
export class AwaitingAccess {
  protected readonly auth = inject(AuthService);
}
