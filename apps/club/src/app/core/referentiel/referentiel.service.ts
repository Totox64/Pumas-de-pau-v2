import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { map } from 'rxjs';
import type {
  AssignPlayerTeamInput,
  CategoryDto,
  CategoryInput,
  CreatePlayerInput,
  CreateTeamInput,
  EffectifDto,
  PlayerDto,
  TeamDto,
  UpdatePlayerInput,
  UpdateTeamInput,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * Consommation du contrat **référentiel** (US002-BACK, `@pumas/shared-contracts`
 * `referentiel.ts`) : catégories / équipes / joueurs, rattachement joueur ↔
 * équipe, vue effectif. Côté API (`requireRole`, DT-006), la plupart des
 * routes exigent le rôle `bureau-admin` — exception : `GET /teams/:id/effectif`
 * exige le rôle `coach`, l'écran qui l'affiche restant lui-même derrière
 * `roleGuard('coach')` (pas de hiérarchie : un `bureau-admin` sans rôle
 * `coach` n'y accède pas). Ce service ne fait qu'appeler l'API avec le cookie de session
 * (`withCredentials: true`, même pattern qu'`AuthService`) ; l'autorisation
 * réelle reste vérifiée par le serveur, jamais ici.
 *
 * Déballe les enveloppes de réponse (`{ category }`, `{ categories }`, …) —
 * les composants d'écran manipulent directement les DTO, jamais l'enveloppe.
 */
@Injectable({ providedIn: 'root' })
export class ReferentielService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  // ── Catégories ───────────────────────────────────────────────────────────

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

  // ── Équipes ──────────────────────────────────────────────────────────────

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
   * Effectif complet d'une équipe (CA2 : le joueur rattaché apparaît **sans
   * re-saisie**). Réservé au rôle `coach` côté API (`requireRole('coach')`) ;
   * l'écran front est protégé par `roleGuard('coach')`, sans hiérarchie avec
   * `bureau-admin`.
   */
  getEffectif(teamId: string): Observable<EffectifDto> {
    return this.http.get<EffectifDto>(
      `${this.baseUrl}/teams/${teamId}/effectif`,
      {
        withCredentials: true,
      },
    );
  }

  // ── Joueurs ──────────────────────────────────────────────────────────────

  listPlayers(): Observable<PlayerDto[]> {
    return this.http
      .get<{ players: PlayerDto[] }>(`${this.baseUrl}/players`, {
        withCredentials: true,
      })
      .pipe(map((response) => response.players));
  }

  createPlayer(input: CreatePlayerInput): Observable<PlayerDto> {
    return this.http
      .post<{ player: PlayerDto }>(`${this.baseUrl}/players`, input, {
        withCredentials: true,
      })
      .pipe(map((response) => response.player));
  }

  updatePlayer(id: string, input: UpdatePlayerInput): Observable<PlayerDto> {
    return this.http
      .put<{ player: PlayerDto }>(`${this.baseUrl}/players/${id}`, input, {
        withCredentials: true,
      })
      .pipe(map((response) => response.player));
  }

  deletePlayer(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/players/${id}`, {
      withCredentials: true,
    });
  }

  /** Rattachement joueur ↔ équipe (`teamId: null` détache — CA2). */
  assignPlayerTeam(id: string, teamId: string | null): Observable<PlayerDto> {
    const input: AssignPlayerTeamInput = { teamId };
    return this.http
      .put<{ player: PlayerDto }>(`${this.baseUrl}/players/${id}/team`, input, {
        withCredentials: true,
      })
      .pipe(map((response) => response.player));
  }
}
