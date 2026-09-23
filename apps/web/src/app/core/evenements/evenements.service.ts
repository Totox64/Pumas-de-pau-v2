import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  EventDto,
  EventInput,
  EventsQuery,
  TeamDto,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * Consommation de `/events` (écran Événements, `coach` ou `bureau-admin`).
 * Le périmètre d'équipes est appliqué par le serveur (DT-006) ; ce service
 * ne fait qu'appeler l'API avec le cookie de session et déballer les
 * enveloppes (`{ teams }`, `{ events }`, `{ event }`).
 */
@Injectable({ providedIn: 'root' })
export class EvenementsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** Équipes du périmètre de l'appelant (select du formulaire et filtre). */
  listTeams(): Observable<TeamDto[]> {
    return this.http
      .get<{ teams: TeamDto[] }>(`${this.baseUrl}/events/teams`, {
        withCredentials: true,
      })
      .pipe(map((r) => r.teams));
  }

  list(query: EventsQuery): Observable<EventDto[]> {
    let params = new HttpParams().set('from', query.from).set('to', query.to);
    if (query.teamId) params = params.set('teamId', query.teamId);
    if (query.type) params = params.set('type', query.type);
    return this.http
      .get<{ events: EventDto[] }>(`${this.baseUrl}/events`, {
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
}
