import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import type { EventTeamDto } from '@pumas/shared-contracts';
import { EventsService } from '../../core/events/events.service';
import { Page } from '../../shared/page/page';

/** Query params telling the roster page it was reached from "Mes équipes". */
export const FROM_MY_TEAMS = { depuis: 'mes-equipes' } as const;

/**
 * "Mes équipes": the teams the caller coaches (`coached` of
 * `GET /events/teams`), sorted by name, each linking to its roster. Protected
 * by `roleGuard('coach')` (`app.routes.ts`).
 */
@Component({
  selector: 'app-my-teams',
  imports: [Page, RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './my-teams.html',
  styleUrl: './my-teams.scss',
})
export class MyTeams implements OnInit {
  private readonly events = inject(EventsService);

  protected readonly fromMyTeams = FROM_MY_TEAMS;
  protected readonly teams = signal<readonly EventTeamDto[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly coachedTeams = computed(() =>
    this.teams()
      .filter((team) => team.coached)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  );

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.events.listTeams().subscribe({
      next: (teams) => {
        this.teams.set(teams);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
