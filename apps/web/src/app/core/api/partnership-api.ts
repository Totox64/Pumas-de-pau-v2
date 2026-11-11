import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { PublicDocumentsResponse } from '@pumas/shared-contracts';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api-base-url';

const DOCUMENTS_URL = `${API_BASE_URL}/public/partnership/documents`;

/** `/api/public/partnership/documents/<encoded file name>`. */
export function partnershipDocumentHref(fileName: string): string {
  return `${DOCUMENTS_URL}/${encodeURIComponent(fileName)}`;
}

@Injectable({ providedIn: 'root' })
export class PartnershipApi {
  private readonly http = inject(HttpClient);

  documents(): Observable<PublicDocumentsResponse> {
    return this.http.get<PublicDocumentsResponse>(DOCUMENTS_URL);
  }
}
