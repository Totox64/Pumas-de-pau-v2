import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { type EventTeamDto, hasRole } from '@pumas/shared-contracts';
import { map, tap } from 'rxjs';
import { API_BASE_URL } from '../auth/api-base-url';
import { AuthService } from '../auth/auth.service';

/**
 * Teams the signed-in coach coaches (`coached` of `GET /events/teams`),
 * sorted by name. Loaded once per coach session and shared by the navigation
 * ("Mes équipes" / "Mon équipe"), the "Mes équipes" page and the roster
 * breadcrumb; reloaded when the account changes or on {@link reload}. A
 * failed reload keeps the list already known for the same account.
 * Calls the API itself rather than `EventsService.listTeams()`: the shell
 * injects this service, and `EventsService` would join the initial bundle
 * (DT-022).
 */
@Injectable({ providedIn: 'root' })
export class CoachedTeamsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);

  /** The signed-in coach's id, `undefined` when not a coach. */
  private readonly coachId = computed(() => {
    const user = this.auth.currentUser();
    return user && hasRole(user.roles, 'coach') ? user.id : undefined;
  });

  /** The last list loaded successfully, with the coach it belongs to. */
  private readonly lastLoaded = signal<{
    coachId: string;
    teams: readonly EventTeamDto[];
  } | null>(null);

  private readonly resource = rxResource({
    params: () => this.coachId(),
    stream: ({ params: coachId }) =>
      this.http
        .get<{ teams: EventTeamDto[] }>(`${this.baseUrl}/events/teams`, {
          withCredentials: true,
        })
        .pipe(
          map(({ teams }) =>
            teams
              .filter((team) => team.coached)
              .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
          ),
          tap((teams) => this.lastLoaded.set({ coachId, teams })),
        ),
  });

  /**
   * Coached teams; `undefined` while not loaded, for a non-coach, or when the
   * first load of this account failed. A failed reload keeps the last list.
   */
  readonly teams = computed<readonly EventTeamDto[] | undefined>(() => {
    const last = this.lastLoaded();
    return last && last.coachId === this.coachId() ? last.teams : undefined;
  });

  /** The load failed and no list of this account is known. */
  readonly failed = computed(
    () => this.resource.status() === 'error' && this.teams() === undefined,
  );

  /** A (re)load is in flight: {@link teams} may still hold the previous list. */
  readonly loading = this.resource.isLoading;

  /** The first load is in flight: no list known yet (not a reload). */
  readonly firstLoading = computed(
    () => this.teams() === undefined && this.loading(),
  );

  /** The only coached team, `null` when there are none, several or unknown. */
  readonly singleTeam = computed<EventTeamDto | null>(() => {
    const teams = this.teams();
    return teams?.length === 1 ? teams[0] : null;
  });

  reload(): void {
    this.resource.reload();
  }
}
