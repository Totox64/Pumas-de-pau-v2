import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { map } from 'rxjs';
import type {
  CategoryDto,
  CategoryInput,
  CreateTeamInput,
  EffectifDto,
  FollowedChampionshipDto,
  TeamDto,
  UpdateTeamInput,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * Consumes the **reference data** contract (`@pumas/shared-contracts`
 * `referentiel.ts`): categories, teams and the team roster view. On the API
 * side (`requireRole`, DT-006), the category and team routes require the
 * `bureau-admin` role; `GET /teams/:id/effectif` is served to the team's
 * coaches only, and the screen that displays it stays behind
 * `roleGuard('coach')` (no role hierarchy). This service only calls the API
 * with the session cookie (`withCredentials: true`, same pattern as
 * `AuthService`); real authorization is always enforced by the server, never
 * here.
 *
 * Unwraps the response envelopes (`{ category }`, `{ categories }`, ...):
 * screen components handle the DTOs directly, never the envelope.
 */
@Injectable({ providedIn: 'root' })
export class ReferentielService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  // ── Categories ───────────────────────────────────────────────────────────

  listCategories(): Observable<CategoryDto[]> {
    return this.http
      .get<{ categories: CategoryDto[] }>(`${this.baseUrl}/categories`, {
        withCredentials: true,
      })
      .pipe(map((response) => response.categories));
  }

  createCategory(input: CategoryInput): Observable<CategoryDto> {
    return this.http
      .post<{ category: CategoryDto }>(`${this.baseUrl}/categories`, input, {
        withCredentials: true,
      })
      .pipe(map((response) => response.category));
  }

  updateCategory(id: string, input: CategoryInput): Observable<CategoryDto> {
    return this.http
      .put<{ category: CategoryDto }>(
        `${this.baseUrl}/categories/${id}`,
        input,
        {
          withCredentials: true,
        },
      )
      .pipe(map((response) => response.category));
  }

  deleteCategory(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/categories/${id}`, {
      withCredentials: true,
    });
  }

  // ── Teams ────────────────────────────────────────────────────────────────

  listTeams(): Observable<TeamDto[]> {
    return this.http
      .get<{ teams: TeamDto[] }>(`${this.baseUrl}/teams`, {
        withCredentials: true,
      })
      .pipe(map((response) => response.teams));
  }

  createTeam(input: CreateTeamInput): Observable<TeamDto> {
    return this.http
      .post<{ team: TeamDto }>(`${this.baseUrl}/teams`, input, {
        withCredentials: true,
      })
      .pipe(map((response) => response.team));
  }

  updateTeam(id: string, input: UpdateTeamInput): Observable<TeamDto> {
    return this.http
      .put<{ team: TeamDto }>(`${this.baseUrl}/teams/${id}`, input, {
        withCredentials: true,
      })
      .pipe(map((response) => response.team));
  }

  deleteTeam(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/teams/${id}`, {
      withCredentials: true,
    });
  }

  /**
   * Roster of a team: the accounts holding the `joueur` role in it. Served to
   * the team's coaches only; the front screen is behind `roleGuard('coach')`.
   */
  getEffectif(teamId: string): Observable<EffectifDto> {
    return this.http.get<EffectifDto>(
      `${this.baseUrl}/teams/${encodeURIComponent(teamId)}/effectif`,
      {
        withCredentials: true,
      },
    );
  }

  // ── Followed championships (stats) ───────────────────────────────────────

  listFollowedChampionships(): Observable<FollowedChampionshipDto[]> {
    return this.http
      .get<{
        championships: FollowedChampionshipDto[];
      }>(`${this.baseUrl}/championnats-suivis`, { withCredentials: true })
      .pipe(map((response) => response.championships));
  }

  /** `url`: the team page on the federation site; the API validates it. */
  followChampionship(
    teamId: string,
    url: string,
  ): Observable<FollowedChampionshipDto> {
    return this.http
      .post<{
        championship: FollowedChampionshipDto;
      }>(
        `${this.baseUrl}/teams/${encodeURIComponent(teamId)}/championnats`,
        { url },
        { withCredentials: true },
      )
      .pipe(map((response) => response.championship));
  }

  unfollowChampionship(
    teamId: string,
    championshipId: string,
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/teams/${encodeURIComponent(teamId)}/championnats/${encodeURIComponent(championshipId)}`,
      { withCredentials: true },
    );
  }
}
