import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { ActivatedRoute } from '@angular/router';
import { hasRole, type EffectifDto } from '@pumas/shared-contracts';
import { AuthService } from '../../../core/auth/auth.service';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';
import { CoachedTeamsService } from '../../../core/teams/coached-teams.service';
import { PhoneLink } from '../../../shared/contact-details/phone-link';
import { type Crumb, Page } from '../../../shared/page/page';
import { FROM_MY_TEAMS } from '../../my-teams/my-teams-link';
import { REFERENCE_DATA_BREADCRUMB } from '../reference-data-breadcrumb';

const MY_TEAMS_BREADCRUMB: readonly Crumb[] = [
  { label: 'Mes équipes', link: '/mes-equipes' },
];

/**
 * **Roster** view of a team (US-002, AC2): read-only, no input field. It lists
 * the accounts with the `joueur` role that play in the team, so a player added
 * to the team **appears here without re-entry**, each with their phone and
 * effective emergency contacts (DF-024), never their address. The API only
 * serves it to the coaches of the team; anyone else gets the error "Équipe
 * introuvable.". Protected by `roleGuard('coach')` (`app.routes.ts`); without
 * a hierarchy, a `bureau-admin` without the `coach` role cannot access it.
 */
@Component({
  selector: 'app-reference-data-roster',
  imports: [Page, MatCardModule, PhoneLink],
  templateUrl: './roster.html',
  styleUrl: './roster.scss',
})
export class Roster implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly referenceData = inject(ReferentielService);

  private readonly auth = inject(AuthService);
  private readonly coachedTeams = inject(CoachedTeamsService);

  /**
   * The roster is reached from "Mes équipes" (`FROM_MY_TEAMS` query params)
   * or from Reference data › Teams. Without the query params, a
   * `bureau-admin` follows the reference data trail; a coach without
   * `bureau-admin` cannot open those pages, so they get "Mes équipes". A
   * coach of a single team gets no trail: "Mon équipe" leads here directly.
   */
  protected readonly breadcrumb = computed<readonly Crumb[]>(() => {
    if (!this.fromMyTeams && hasRole(this.auth.roles(), 'bureau-admin')) {
      return [
        ...REFERENCE_DATA_BREADCRUMB,
        { label: 'Équipes', link: '/referentiel/equipes' },
      ];
    }
    return this.coachedTeams.singleTeam() ? [] : MY_TEAMS_BREADCRUMB;
  });
  protected readonly roster = signal<EffectifDto | null>(null);
  protected readonly heading = computed(() => {
    const roster = this.roster();
    return roster ? `Effectif — ${roster.team.name}` : 'Effectif';
  });
  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  private readonly fromMyTeams =
    this.route.snapshot.queryParamMap.get('depuis') === FROM_MY_TEAMS.depuis;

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
