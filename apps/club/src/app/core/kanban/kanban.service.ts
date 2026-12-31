import { HttpClient, HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { filter, map, type Observable } from 'rxjs';
import type {
  KanbanBoardResponse,
  KanbanStatus,
  KanbanTicketCreation,
  KanbanTicketDetailDto,
  KanbanTicketEdit,
  KanbanTicketResponse,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** An upload reports its progress, then answers the whole ticket. */
export type KanbanUploadEvent =
  | { readonly kind: 'progress'; readonly percent: number }
  | { readonly kind: 'done'; readonly ticket: KanbanTicketDetailDto };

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

  ticket(id: string): Observable<KanbanTicketDetailDto> {
    return this.http
      .get<KanbanTicketResponse>(this.one(id), this.options)
      .pipe(map((r) => r.ticket));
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

  setStatus(
    id: string,
    status: KanbanStatus,
  ): Observable<KanbanTicketDetailDto> {
    return this.http
      .put<KanbanTicketResponse>(
        `${this.one(id)}/status`,
        { status },
        this.options,
      )
      .pipe(map((r) => r.ticket));
  }

  assign(id: string, userId: string): Observable<KanbanTicketDetailDto> {
    return this.http
      .put<KanbanTicketResponse>(this.assignee(id, userId), {}, this.options)
      .pipe(map((r) => r.ticket));
  }

  unassign(id: string, userId: string): Observable<KanbanTicketDetailDto> {
    return this.http
      .delete<KanbanTicketResponse>(this.assignee(id, userId), this.options)
      .pipe(map((r) => r.ticket));
  }

  /** The ticket with its comments and files. */
  remove(id: string): Observable<unknown> {
    return this.http.delete(this.one(id), this.options);
  }

  addComment(id: string, body: string): Observable<KanbanTicketDetailDto> {
    return this.http
      .post<KanbanTicketResponse>(
        `${this.one(id)}/comments`,
        { body },
        this.options,
      )
      .pipe(map((r) => r.ticket));
  }

  updateComment(
    id: string,
    commentId: string,
    body: string,
  ): Observable<KanbanTicketDetailDto> {
    return this.http
      .put<KanbanTicketResponse>(
        this.comment(id, commentId),
        { body },
        this.options,
      )
      .pipe(map((r) => r.ticket));
  }

  removeComment(
    id: string,
    commentId: string,
  ): Observable<KanbanTicketDetailDto> {
    return this.http
      .delete<KanbanTicketResponse>(this.comment(id, commentId), this.options)
      .pipe(map((r) => r.ticket));
  }

  /**
   * `ngsw-bypass`: the service worker would otherwise relay the request, and
   * its progress would be lost.
   */
  uploadFile(id: string, file: File): Observable<KanbanUploadEvent> {
    const body = new FormData();
    body.append('file', file);
    return this.http
      .post<KanbanTicketResponse>(`${this.one(id)}/files`, body, {
        ...this.options,
        headers: { 'ngsw-bypass': 'true' },
        reportUploadProgress: true,
        observe: 'events',
      })
      .pipe(
        map((event): KanbanUploadEvent | null => {
          if (event.type === HttpEventType.Response && event.body) {
            return { kind: 'done', ticket: event.body.ticket };
          }
          if (event.type === HttpEventType.UploadProgress && event.total) {
            const percent = Math.round((event.loaded / event.total) * 100);
            return { kind: 'progress', percent };
          }
          return null;
        }),
        filter((event) => event !== null),
      );
  }

  removeFile(id: string, fileId: string): Observable<KanbanTicketDetailDto> {
    return this.http
      .delete<KanbanTicketResponse>(this.file(id, fileId), this.options)
      .pipe(map((r) => r.ticket));
  }

  /** Download address, sent as an attachment by the API. */
  fileUrl(id: string, fileId: string): string {
    return this.file(id, fileId);
  }

  private file(id: string, fileId: string): string {
    return `${this.one(id)}/files/${encodeURIComponent(fileId)}`;
  }

  private comment(id: string, commentId: string): string {
    return `${this.one(id)}/comments/${encodeURIComponent(commentId)}`;
  }

  private assignee(id: string, userId: string): string {
    return `${this.one(id)}/assignees/${encodeURIComponent(userId)}`;
  }

  private one(id: string): string {
    return `${this.baseUrl}/kanban/tickets/${encodeURIComponent(id)}`;
  }
}
