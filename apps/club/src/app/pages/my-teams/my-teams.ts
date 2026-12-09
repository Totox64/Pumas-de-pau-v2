import { Component, OnInit, effect, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { CoachedTeamsService } from '../../core/teams/coached-teams.service';
import { Page } from '../../shared/page/page';
import { FROM_MY_TEAMS } from './my-teams-link';

/**
 * "Mes équipes": the teams the caller coaches ({@link CoachedTeamsService}),
 * each linking to its roster. A coach of a single team is sent straight to
 * its roster (the navigation already links there as "Mon équipe"). Protected
 * by `roleGuard('coach')` (`app.routes.ts`).
 */
@Component({
  selector: 'app-my-teams',
  imports: [Page, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './my-teams.html',
  styleUrl: './my-teams.scss',
})
export class MyTeams implements OnInit {
  private readonly coachedTeams = inject(CoachedTeamsService);
  private readonly router = inject(Router);

  protected readonly fromMyTeams = FROM_MY_TEAMS;
  protected readonly teams = this.coachedTeams.teams;
  protected readonly failed = this.coachedTeams.failed;

  constructor() {
    effect(() => {
      // Wait for this visit's reload (the cached list is kept if it fails).
      const team = this.coachedTeams.singleTeam();
      if (team && !this.coachedTeams.loading()) {
        void this.router.navigate(
          ['/referentiel/equipes', team.id, 'effectif'],
          { queryParams: FROM_MY_TEAMS, replaceUrl: true },
        );
      }
    });
  }

  /** Refreshes the list on every visit: team assignments may have changed. */
  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.coachedTeams.reload();
  }
}
