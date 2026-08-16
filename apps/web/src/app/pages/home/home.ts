import { Component } from '@angular/core';

/**
 * Page d'accueil placeholder (SOCLE-T02) : valide le routing de base de
 * l'app shell. Aucun contenu métier — les vraies pages (vitrine US-003,
 * connexion US-001…) remplaceront ce composant.
 */
@Component({
  selector: 'app-home',
  template: `<p>Bienvenue sur l'application des Pumas de Pau.</p>`,
})
export class Home {}
