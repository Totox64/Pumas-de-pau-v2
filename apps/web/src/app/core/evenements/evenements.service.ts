import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  EventDto,
  EventInput,
  EventListItemDto,
  EventTeamDto,
  EventsQuery,
  LockRequest,
  MatchOfficialsDetailDto,
  MatchOfficialsSummaryDto,
  RespondRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * Consommation de `/events` (écran Événements, `coach`, `bureau-admin`,
 * `officiel` ou `officiel-admin`).
 * Le périmètre d'équipes est appliqué par le serveur (DT-006) ; ce service
 * ne fait qu'appeler l'API avec le cookie de session et déballer les
 * enveloppes (`{ teams }`, `{ events }`, `{ event }`, `{ officials }`).
 */
@Injectable({ providedIn: 'root' })
export class EvenementsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** Équipes visibles par l'appelant, chacune avec `editable` (périmètre d'édition) et `officialDefaults`. */
  listTeams(): Observable<EventTeamDto[]> {
    return this.http
      .get<{ teams: EventTeamDto[] }>(`${this.baseUrl}/events/teams`, {
        withCredentials: true,
      })
      .pipe(map((r) => r.teams));
  }

  list(query: EventsQuery): Observable<EventListItemDto[]> {
    let params = new HttpParams().set('from', query.from).set('to', query.to);
    if (query.teamId) params = params.set('teamId', query.teamId);
    if (query.type) params = params.set('type', query.type);
    return this.http
      .get<{ events: EventListItemDto[] }>(`${this.baseUrl}/events`, {
        params,
        withCredentials: true,
      })
      .pipe(map((r) => r.events));
  }

  create(input: EventInput): Observable<EventDto> {
    return this.http
      .post<{ event: EventDto }>(`${this.baseUrl}/events`, input, {
        withCredentials: true,
      })
      .pipe(map((r) => r.event));
  }

  update(id: string, input: EventInput): Observable<EventDto> {
    return this.http
      .put<{ event: EventDto }>(`${this.baseUrl}/events/${id}`, input, {
        withCredentials: true,
      })
      .pipe(map((r) => r.event));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/events/${id}`, {
      withCredentials: true,
    });
  }

  officials(id: string): Observable<MatchOfficialsDetailDto> {
    return this.http
      .get<{ officials: MatchOfficialsDetailDto }>(
        `${this.baseUrl}/events/${id}/officiels`,
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }

  respond(
    id: string,
    body: RespondRequest,
  ): Observable<MatchOfficialsSummaryDto> {
    return this.http
      .put<{ officials: MatchOfficialsSummaryDto }>(
        `${this.baseUrl}/events/${id}/officiels/reponse`,
        body,
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }

  lock(id: string, body: LockRequest): Observable<MatchOfficialsDetailDto> {
    return this.http
      .put<{ officials: MatchOfficialsDetailDto }>(
        `${this.baseUrl}/events/${id}/officiels/verrou`,
        body,
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }

  unlock(id: string): Observable<MatchOfficialsDetailDto> {
    return this.http
      .delete<{ officials: MatchOfficialsDetailDto }>(
        `${this.baseUrl}/events/${id}/officiels/verrou`,
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }
}
