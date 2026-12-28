import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  EventDto,
  EventInput,
  EventListItemDto,
  EventSeriesDto,
  EventSeriesInput,
  EventTeamDto,
  EventTeamsResponse,
  EventsQuery,
  FollowingSessionsDto,
  LockRequest,
  MatchOfficialsDetailDto,
  MatchOfficialsSummaryDto,
  OfficialsRequirement,
  RespondRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * Consumes `/events` (Events screen; `coach`, `bureau-admin`, `officiel` or
 * `officiel-admin`).
 * The team scope is enforced by the server (DT-006); this service only calls
 * the API with the session cookie and unwraps the envelopes (`{ teams }`,
 * `{ events }`, `{ event }`, `{ officials }`).
 */
@Injectable({ providedIn: 'root' })
export class EventsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /**
   * `:id` path segment, percent-encoded: `/`, `?` and `#` of an id read from
   * the URL (`?evenement=`) cannot add a segment, a query or a fragment.
   * `encodeURIComponent` leaves `.` and `..` untouched: callers reject
   * non-UUID ids before calling (see the Events page deep link).
   */
  private segment(id: string): string {
    return encodeURIComponent(id);
  }

  /** Teams visible to the caller, each with `editable` (edit scope) and `officialDefaults`. */
  listTeams(): Observable<EventTeamDto[]> {
    return this.http
      .get<{ teams: EventTeamDto[] }>(`${this.baseUrl}/events/teams`, {
        withCredentials: true,
      })
      .pipe(map((r) => r.teams));
  }

  /** Same call as `listTeams`, with what a caller without any team can still read. */
  teamScope(): Observable<EventTeamsResponse> {
    return this.http.get<EventTeamsResponse>(`${this.baseUrl}/events/teams`, {
      withCredentials: true,
    });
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

  /** One event as the list serves it (`{ event, editable, officials }`); 404 if missing or invisible. */
  get(id: string): Observable<EventListItemDto> {
    return this.http.get<EventListItemDto>(
      `${this.baseUrl}/events/${this.segment(id)}`,
      {
        withCredentials: true,
      },
    );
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
      .put<{ event: EventDto }>(
        `${this.baseUrl}/events/${this.segment(id)}`,
        input,
        {
          withCredentials: true,
        },
      )
      .pipe(map((r) => r.event));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/events/${this.segment(id)}`,
      {
        withCredentials: true,
      },
    );
  }

  /** Creates every session of a training series at once. */
  createSeries(input: EventSeriesInput): Observable<EventSeriesDto> {
    return this.http
      .post<{ series: EventSeriesDto }>(
        `${this.baseUrl}/events/series`,
        input,
        { withCredentials: true },
      )
      .pipe(map((r) => r.series));
  }

  /** What "this session and the following ones" covers. */
  following(id: string): Observable<FollowingSessionsDto> {
    return this.http.get<FollowingSessionsDto>(
      `${this.baseUrl}/events/${this.segment(id)}/suivantes`,
      { withCredentials: true },
    );
  }

  updateFollowing(id: string, input: EventInput): Observable<EventDto> {
    return this.http
      .put<{ event: EventDto }>(
        `${this.baseUrl}/events/${this.segment(id)}/suivantes`,
        input,
        { withCredentials: true },
      )
      .pipe(map((r) => r.event));
  }

  removeFollowing(id: string): Observable<void> {
    return this.http
      .delete<{ count: number }>(
        `${this.baseUrl}/events/${this.segment(id)}/suivantes`,
        { withCredentials: true },
      )
      .pipe(map(() => undefined));
  }

  officials(id: string): Observable<MatchOfficialsDetailDto> {
    return this.http
      .get<{ officials: MatchOfficialsDetailDto }>(
        `${this.baseUrl}/events/${this.segment(id)}/officiels`,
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
        `${this.baseUrl}/events/${this.segment(id)}/officiels/reponse`,
        body,
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }

  lock(id: string, body: LockRequest): Observable<MatchOfficialsDetailDto> {
    return this.http
      .put<{ officials: MatchOfficialsDetailDto }>(
        `${this.baseUrl}/events/${this.segment(id)}/officiels/verrou`,
        body,
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }

  unlock(id: string): Observable<MatchOfficialsDetailDto> {
    return this.http
      .delete<{ officials: MatchOfficialsDetailDto }>(
        `${this.baseUrl}/events/${this.segment(id)}/officiels/verrou`,
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }

  /**
   * Validates (first call) or edits the officials requirement — `officiel-admin`
   * only. `officialsLeadDays` (`0` = open at once) is left unchanged without it.
   */
  validateOfficials(
    id: string,
    officials: OfficialsRequirement,
    officialsLeadDays?: number,
  ): Observable<MatchOfficialsDetailDto> {
    return this.http
      .put<{ officials: MatchOfficialsDetailDto }>(
        `${this.baseUrl}/events/${this.segment(id)}/officiels/besoin`,
        { officials, officialsLeadDays },
        { withCredentials: true },
      )
      .pipe(map((r) => r.officials));
  }
}
