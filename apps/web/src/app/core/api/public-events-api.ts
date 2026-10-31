import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { PublicEventsResponse } from '@pumas/shared-contracts';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api-base-url';

@Injectable({ providedIn: 'root' })
export class PublicEventsApi {
  private readonly http = inject(HttpClient);

  thisWeek(): Observable<PublicEventsResponse> {
    return this.http.get<PublicEventsResponse>(`${API_BASE_URL}/public/events`);
  }

  month(month: string): Observable<PublicEventsResponse> {
    return this.http.get<PublicEventsResponse>(
      `${API_BASE_URL}/public/events`,
      {
        params: new HttpParams().set('month', month),
      },
    );
  }
}
