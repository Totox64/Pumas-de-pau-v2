import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { PublicPartnersResponse } from '@pumas/shared-contracts';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api-base-url';

const PARTNERS_URL = `${API_BASE_URL}/public/partners`;

/** `/api/public/partners/logos/<encoded file name>`. */
export function partnerLogoSrc(fileName: string): string {
  return `${PARTNERS_URL}/logos/${encodeURIComponent(fileName)}`;
}

@Injectable({ providedIn: 'root' })
export class PartnersApi {
  private readonly http = inject(HttpClient);

  partners(): Observable<PublicPartnersResponse> {
    return this.http.get<PublicPartnersResponse>(PARTNERS_URL);
  }
}
