import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { type EventTeamDto, hasRole } from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { API_BASE_URL } from '../auth/api-base-url';
import { AuthService } from '../auth/auth.service';

/**
 * Teams the signed-in coach coaches (`coached` of `GET /events/teams`),
 * sorted by name. Loaded once per coach session and shared by the navigation
 * ("Mes équipes" / "Mon équipe"), the "Mes équipes" page and the roster
 * breadcrumb; reloaded when the account changes or on {@link reload}.
 * Calls the API itself rather than `EventsService.listTeams()`: the shell
 * injects this service, and `EventsService` would join the initial bundle
 * (DT-022).
 */
@Injectable({ providedIn: 'root' })
export class CoachedTeamsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);

  private readonly resource = rxResource({
    params: () => {
      const user = this.auth.currentUser();
      return user && hasRole(user.roles, 'coach') ? user.id : undefined;
    },
    stream: () =>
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
        ),
  });

  /** Coached teams; `undefined` while not loaded (or not a coach, or failed). */
  readonly teams = computed<readonly EventTeamDto[] | undefined>(() =>
    this.resource.hasValue() ? this.resource.value() : undefined,
  );

  readonly failed = computed(() => this.resource.status() === 'error');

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
