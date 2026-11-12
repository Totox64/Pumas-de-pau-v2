import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  DocumentResponse,
  PublicDocumentDto,
  PublicDocumentsResponse,
} from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { API_BASE_URL } from '../auth/api-base-url';

/** R2 prefix of the site documents managed by the bureau (DT-056). */
export type SiteDocumentsKind = 'registration' | 'partnership';

/**
 * Bureau-admin management of the site documents (DT-056): registration
 * documents and partnership file, under `/api/<kind>/documents`. Uploads are
 * `multipart/form-data`; the file name always travels encoded in the path
 * (names may hold `%`, `#`, `°`…). Calls carry the session cookie; the
 * server checks the `bureau-admin` role.
 */
@Injectable({ providedIn: 'root' })
export class SiteDocumentsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(kind: SiteDocumentsKind): Observable<PublicDocumentDto[]> {
    return this.http
      .get<PublicDocumentsResponse>(this.collectionUrl(kind), {
        withCredentials: true,
      })
      .pipe(map((response) => [...response.documents]));
  }

  add(
    kind: SiteDocumentsKind,
    file: File,
    label: string,
  ): Observable<PublicDocumentDto> {
    const body = new FormData();
    body.append('file', file);
    body.append('label', label);
    return this.http
      .post<DocumentResponse>(this.collectionUrl(kind), body, {
        withCredentials: true,
      })
      .pipe(map((response) => response.document));
  }

  rename(
    kind: SiteDocumentsKind,
    fileName: string,
    label: string,
  ): Observable<PublicDocumentDto> {
    return this.http
      .patch<DocumentResponse>(
        this.documentUrl(kind, fileName),
        { label },
        { withCredentials: true },
      )
      .pipe(map((response) => response.document));
  }

  replace(
    kind: SiteDocumentsKind,
    fileName: string,
    file: File,
  ): Observable<PublicDocumentDto> {
    const body = new FormData();
    body.append('file', file);
    return this.http
      .put<DocumentResponse>(this.documentUrl(kind, fileName), body, {
        withCredentials: true,
      })
      .pipe(map((response) => response.document));
  }

  remove(kind: SiteDocumentsKind, fileName: string): Observable<void> {
    return this.http.delete<void>(this.documentUrl(kind, fileName), {
      withCredentials: true,
    });
  }

  /** Public download URL: /api/public/<kind>/documents/<encoded file name>. */
  downloadHref(kind: SiteDocumentsKind, fileName: string): string {
    return `${this.baseUrl}/public/${kind}/documents/${encodeURIComponent(fileName)}`;
  }

  private collectionUrl(kind: SiteDocumentsKind): string {
    return `${this.baseUrl}/${kind}/documents`;
  }

  private documentUrl(kind: SiteDocumentsKind, fileName: string): string {
    return `${this.collectionUrl(kind)}/${encodeURIComponent(fileName)}`;
  }
}
