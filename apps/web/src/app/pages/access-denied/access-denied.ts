import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Page } from '../../shared/page/page';

/**
 * "Access denied" page (independent roles): redirect target of
 * `roleGuard` when a **logged-in** user lacks the required role (not to be
 * confused with the `/login` redirect, reserved for logged-out visitors).
 */
@Component({
  selector: 'app-access-denied',
  template: `
    <app-page
      width="narrow"
      kicker="Accès refusé"
      heading="Cette page demande un rôle que vous n'avez pas"
    >
      <p pageSummary>
        Les rôles sont indépendants : être membre du bureau ne donne pas les
        accès coach. Contactez le bureau si vous pensez qu'il s'agit d'une
        erreur.
      </p>
      <a mat-flat-button routerLink="/">Retour à l'accueil</a>
    </app-page>
  `,
  imports: [RouterLink, MatButton, Page],
})
export class AccessDenied {}
