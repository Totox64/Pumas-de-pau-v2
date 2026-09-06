import { Component } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterLink } from '@angular/router';

/**
 * Hub de navigation du **référentiel** (US-002) : point d'entrée
 * `/referentiel`, protégé `bureau-admin`, vers les 3 écrans de gestion
 * (catégories/équipes/joueurs). La vue effectif se rejoint depuis l'écran
 * équipes (un lien par équipe), pas depuis ce hub.
 */
@Component({
  selector: 'app-referentiel-home',
  imports: [RouterLink, MatCardModule, MatIconModule, MatListModule],
  templateUrl: './referentiel-home.html',
  styleUrl: './referentiel-home.scss',
})
export class ReferentielHome {}
