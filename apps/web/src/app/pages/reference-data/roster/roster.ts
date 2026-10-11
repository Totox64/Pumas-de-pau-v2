import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatListModule } from '@angular/material/list';
import { ActivatedRoute } from '@angular/router';
import { hasRole, type EffectifDto } from '@pumas/shared-contracts';
import { AuthService } from '../../../core/auth/auth.service';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';
import { type Crumb, Page } from '../../../shared/page/page';
import { REFERENCE_DATA_BREADCRUMB } from '../reference-data-breadcrumb';

/**
 * **Roster** view of a team (US-002, AC2): read-only, no input field. A
 * player attached via the `players` screen **appears here without re-entry**
 * — this is the proof of the acceptance criterion, not a second data source.
 * Protected by `roleGuard('coach')` (`app.routes.ts`), aligned with the back
 * endpoint requirement (`requireRole('coach')`); without a hierarchy, a
 * `bureau-admin` without the `coach` role cannot access it.
 */
@Component({
  selector: 'app-reference-data-roster',
  imports: [Page, MatCardModule, MatChipsModule, MatListModule],
  templateUrl: './roster.html',
  styleUrl: './roster.scss',
})
export class Roster implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly referenceData = inject(ReferentielService);

  private readonly auth = inject(AuthService);

  /**
   * The roster is reached from Reference data › Teams: a `bureau-admin`
   * follows that trail. A coach without `bureau-admin` cannot open those
   * pages, so their trail stops at the coach space.
   */
  protected readonly breadcrumb = computed<readonly Crumb[]>(() =>
    hasRole(this.auth.roles(), 'bureau-admin')
      ? [
          ...REFERENCE_DATA_BREADCRUMB,
          { label: 'Équipes', link: '/referentiel/equipes' },
        ]
      : [{ label: 'Espace coach', link: '/espace-coach' }],
  );
  protected readonly roster = signal<EffectifDto | null>(null);
  protected readonly heading = computed(() => {
    const roster = this.roster();
    return roster ? `Effectif — ${roster.team.name}` : 'Effectif';
  });
  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    const teamId = this.route.snapshot.paramMap.get('id');
    if (!teamId) {
      this.errorMessage.set('Équipe introuvable.');
      return;
    }

    this.loading.set(true);
    this.referenceData.getEffectif(teamId).subscribe({
      next: (roster) => {
        this.roster.set(roster);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Équipe introuvable.');
      },
    });
  }
}
