import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Page } from '../../shared/page/page';

/**
 * "Not found" page: target of the catch-all route, so an unknown address
 * shows an explanation and a way back instead of a blank screen. The address
 * is kept as typed (no redirect) so the user can spot a typo.
 */
@Component({
  selector: 'app-not-found',
  template: `
    <app-page width="narrow" kicker="Erreur 404" heading="Page introuvable">
      <p pageSummary>
        Cette adresse ne correspond à aucune page. Vérifiez le lien ou revenez à
        l'accueil.
      </p>
      <a mat-flat-button routerLink="/">Retour à l'accueil</a>
    </app-page>
  `,
  imports: [RouterLink, MatButton, Page],
})
export class NotFound {}
