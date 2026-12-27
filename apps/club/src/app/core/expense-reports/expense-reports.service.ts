import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  ExpenseFormOptionsResponse,
  ExpenseReportDetailDto,
  ExpenseReportInput,
  ExpenseReportResponse,
  ExpenseReportsResponse,
  ExpenseScope,
  ExpenseState,
  ExpenseTicketDto,
  ExpenseTicketResponse,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of the `/api/expense-reports*` routes (envelopes unwrapped). */
@Injectable({ providedIn: 'root' })
export class ExpenseReportsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly options = { withCredentials: true } as const;

  list(scope: ExpenseScope): Observable<ExpenseReportsResponse> {
    return this.http.get<ExpenseReportsResponse>(
      `${this.root()}?scope=${scope}`,
      this.options,
    );
  }

  get(id: string): Observable<ExpenseReportDetailDto> {
    return this.http
      .get<ExpenseReportResponse>(this.one(id), this.options)
      .pipe(map((r) => r.report));
  }

  /** Options of the form: the team's, or the Club's (no team) for `null`. */
  formOptions(teamId: string | null): Observable<ExpenseFormOptionsResponse> {
    const query =
      teamId === null ? '' : `?teamId=${encodeURIComponent(teamId)}`;
    return this.http.get<ExpenseFormOptionsResponse>(
      `${this.root()}/form-options${query}`,
      this.options,
    );
  }

  create(input: ExpenseReportInput): Observable<ExpenseReportDetailDto> {
    return this.http
      .post<ExpenseReportResponse>(this.root(), input, this.options)
      .pipe(map((r) => r.report));
  }

  update(
    id: string,
    input: ExpenseReportInput,
  ): Observable<ExpenseReportDetailDto> {
    return this.http
      .put<ExpenseReportResponse>(this.one(id), input, this.options)
      .pipe(map((r) => r.report));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(this.one(id), this.options);
  }

  setState(
    id: string,
    state: ExpenseState,
  ): Observable<ExpenseReportDetailDto> {
    return this.http
      .put<ExpenseReportResponse>(
        `${this.one(id)}/state`,
        { state },
        this.options,
      )
      .pipe(map((r) => r.report));
  }

  markExported(id: string): Observable<ExpenseReportDetailDto> {
    return this.http
      .put<ExpenseReportResponse>(`${this.one(id)}/exported`, {}, this.options)
      .pipe(map((r) => r.report));
  }

  addTicket(id: string, file: File): Observable<ExpenseTicketDto> {
    const body = new FormData();
    body.append('file', file);
    return this.http
      .post<ExpenseTicketResponse>(
        `${this.one(id)}/tickets`,
        body,
        this.options,
      )
      .pipe(map((r) => r.ticket));
  }

  removeTicket(id: string, ticketId: string): Observable<void> {
    return this.http.delete<void>(this.ticketUrl(id, ticketId), this.options);
  }

  /**
   * URL of a ticket's bytes. Deliberately without a file extension: the
   * service worker caches image extensions and a ticket must never match.
   */
  ticketUrl(id: string, ticketId: string): string {
    return `${this.one(id)}/tickets/${encodeURIComponent(ticketId)}`;
  }

  ticketBytes(id: string, ticketId: string): Observable<ArrayBuffer> {
    return this.http.get(this.ticketUrl(id, ticketId), {
      ...this.options,
      responseType: 'arraybuffer',
    });
  }

  private root(): string {
    return `${this.baseUrl}/expense-reports`;
  }

  private one(id: string): string {
    return `${this.root()}/${encodeURIComponent(id)}`;
  }
}
