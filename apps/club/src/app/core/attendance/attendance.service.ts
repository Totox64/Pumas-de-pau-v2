import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  AttendanceAnswerRequest,
  AttendancePersonDto,
  AttendancePlayerDto,
  AttendanceRateTeamDto,
  AttendanceRatesResponse,
  AttendanceResponse,
  AttendanceStatus,
  InviteesRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * Consumes the attendance routes of an event (`/events/:id/presences`) and
 * the attendance rates. Visibility and rights are enforced by the server
 * (DT-006).
 */
@Injectable({ providedIn: 'root' })
export class AttendanceService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private presences(eventId: string): string {
    return `${this.baseUrl}/events/${encodeURIComponent(eventId)}/presences`;
  }

  get(eventId: string): Observable<AttendanceResponse> {
    return this.http.get<AttendanceResponse>(this.presences(eventId), {
      withCredentials: true,
    });
  }

  answer(
    eventId: string,
    request: AttendanceAnswerRequest,
  ): Observable<AttendanceResponse> {
    return this.http.put<AttendanceResponse>(
      `${this.presences(eventId)}/reponse`,
      request,
      { withCredentials: true },
    );
  }

  /** Coach entry; `null` clears the status. */
  setStatus(
    eventId: string,
    userId: string,
    status: AttendanceStatus | null,
  ): Observable<AttendanceResponse> {
    return this.http.put<AttendanceResponse>(
      `${this.presences(eventId)}/${encodeURIComponent(userId)}`,
      { status },
      { withCredentials: true },
    );
  }

  setInvitees(
    eventId: string,
    request: InviteesRequest,
  ): Observable<AttendanceResponse> {
    return this.http.put<AttendanceResponse>(
      `${this.presences(eventId)}/invites`,
      request,
      { withCredentials: true },
    );
  }

  teamPlayers(teamId: string): Observable<AttendancePersonDto[]> {
    return this.http
      .get<{ players: AttendancePersonDto[] }>(
        `${this.baseUrl}/events/teams/${encodeURIComponent(teamId)}/joueurs`,
        { withCredentials: true },
      )
      .pipe(map((r) => r.players));
  }

  /** Players of the teams of an « Autre » event, each one once. */
  otherPlayers(teamIds: readonly string[]): Observable<AttendancePlayerDto[]> {
    return this.http
      .get<{ players: AttendancePlayerDto[] }>(
        `${this.baseUrl}/events/autre/joueurs`,
        {
          params: new HttpParams({ fromObject: { teamId: [...teamIds] } }),
          withCredentials: true,
        },
      )
      .pipe(map((r) => r.players));
  }

  rates(
    from: string,
    to: string,
  ): Observable<readonly AttendanceRateTeamDto[]> {
    return this.http
      .get<AttendanceRatesResponse>(`${this.baseUrl}/presences/taux`, {
        params: new HttpParams().set('from', from).set('to', to),
        withCredentials: true,
      })
      .pipe(map((r) => r.teams));
  }
}
