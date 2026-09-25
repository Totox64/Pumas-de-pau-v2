import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { MatchOfficialsSummaryDto } from '@pumas/shared-contracts';
import {
  MY_STATUS_ICONS,
  myStatus,
  myStatusLabel,
} from './officiels-affichage';

/**
 * Pastille du statut personnel de l'officiel (icône + libellé, fond plein aux
 * couleurs sémantiques de la maquette pages-officiels). Partagée par la liste
 * des événements, la carte du jour de la vue Mois (compact) et la modale de
 * consultation pour un rendu identique.
 */
@Component({
  selector: 'app-statut-officiel',
  imports: [MatIconModule],
  template: `@if (status(); as s) {
    <mat-icon class="statut__icon">{{ icons[s] }}</mat-icon
    >{{ label() }}
  }`,
  styleUrl: './statut-officiel.scss',
  // Sans statut, la pastille se masque elle-même (pas de coque vide si un
  // consommateur oublie la garde).
  host: {
    '[attr.data-status]': 'status()',
    '[style.display]': "status() ? null : 'none'",
  },
})
export class StatutOfficiel {
  readonly officials = input.required<MatchOfficialsSummaryDto>();

  protected readonly icons = MY_STATUS_ICONS;
  protected readonly status = computed(() => myStatus(this.officials()));
  protected readonly label = computed(() => myStatusLabel(this.officials()));
}
