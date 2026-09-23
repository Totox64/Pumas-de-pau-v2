import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';

/**
 * Page « accès refusé » (rôles indépendants) : cible de redirection de
 * `roleGuard` quand un utilisateur **connecté** n'a pas le rôle requis (à
 * distinguer de la redirection `/login`, réservée aux visiteurs non
 * connectés).
 */
@Component({
  selector: 'app-access-denied',
  template: `
    <section class="access-denied">
      <p class="access-denied__kicker">Accès refusé</p>
      <h1>Cette page demande un rôle que vous n'avez pas</h1>
      <p>
        Les rôles sont indépendants : être membre du bureau ne donne pas les
        accès coach. Contactez le bureau si vous pensez qu'il s'agit d'une
        erreur.
      </p>
      <a mat-flat-button routerLink="/">Retour à l'accueil</a>
    </section>
  `,
  imports: [RouterLink, MatButton],
})
export class AccessDenied {}
