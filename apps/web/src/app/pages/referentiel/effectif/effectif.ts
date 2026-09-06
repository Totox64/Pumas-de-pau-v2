import { Component, OnInit, inject, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatListModule } from '@angular/material/list';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { EffectifDto } from '@pumas/shared-contracts';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';

/**
 * Vue **effectif** d'une équipe (US-002, CA2) : lecture seule, aucun champ de
 * saisie. Un joueur rattaché via l'écran `players` **apparaît ici sans
 * re-saisie** — c'est la preuve du critère d'acceptation, pas une seconde
 * source de données. Protégée par `circleGuard('bureau-admin')`
 * (`app.routes.ts`) ; l'endpoint back exige `coach-staff`, satisfait par le
 * rang supérieur de `bureau-admin`.
 */
@Component({
  selector: 'app-referentiel-effectif',
  imports: [RouterLink, MatCardModule, MatChipsModule, MatListModule],
  templateUrl: './effectif.html',
  styleUrl: './effectif.scss',
})
export class Effectif implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly referentiel = inject(ReferentielService);

  protected readonly effectif = signal<EffectifDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    const teamId = this.route.snapshot.paramMap.get('id');
    if (!teamId) {
      this.errorMessage.set('Équipe introuvable.');
      return;
    }

    this.loading.set(true);
    this.referentiel.getEffectif(teamId).subscribe({
      next: (effectif) => {
        this.effectif.set(effectif);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Équipe introuvable.');
      },
    });
  }
}
