import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  KanbanBoardResponse,
  KanbanTicketCreation,
  KanbanTicketDetailDto,
  KanbanTicketEdit,
  KanbanTicketResponse,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of the `/api/kanban*` routes (envelopes unwrapped). */
@Injectable({ providedIn: 'root' })
export class KanbanService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly options = { withCredentials: true } as const;

  /** The cards, the board members and the file storage usage. */
  board(): Observable<KanbanBoardResponse> {
    return this.http.get<KanbanBoardResponse>(
      `${this.baseUrl}/kanban`,
      this.options,
    );
  }

  create(input: KanbanTicketCreation): Observable<KanbanTicketDetailDto> {
    return this.http
      .post<KanbanTicketResponse>(
        `${this.baseUrl}/kanban/tickets`,
        input,
        this.options,
      )
      .pipe(map((r) => r.ticket));
  }

  /** Title and description. */
  update(
    id: string,
    edit: KanbanTicketEdit,
  ): Observable<KanbanTicketDetailDto> {
    return this.http
      .put<KanbanTicketResponse>(this.one(id), edit, this.options)
      .pipe(map((r) => r.ticket));
  }

  private one(id: string): string {
    return `${this.baseUrl}/kanban/tickets/${encodeURIComponent(id)}`;
  }
}
