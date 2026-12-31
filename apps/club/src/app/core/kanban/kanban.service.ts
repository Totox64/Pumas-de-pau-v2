import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { KanbanBoardResponse } from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of the `/api/kanban*` routes. */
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
}
