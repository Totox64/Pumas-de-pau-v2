import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';

/**
 * Composant racine de la SPA `web` (placeholder de socle — SOCLE-T01).
 *
 * NB périmètre : shell minimal permettant à l'app de builder / lint / tester.
 * L'app shell réel (Angular Material + PWA installable, layout mobile-first,
 * navigation) est posé par SOCLE-T02 (DT-009/010).
 */
@Component({
  imports: [RouterModule],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly title = 'web';
}
