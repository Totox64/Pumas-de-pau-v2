import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  OfficialsOverviewResponse,
  UpdateValidityYearsRequest,
  ValidityYears,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of `GET /officiels` and `PUT /officiels/durees-validite` (officials screen). */
@Injectable({ providedIn: 'root' })
export class OfficialsAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  overview(): Observable<OfficialsOverviewResponse> {
    return this.http.get<OfficialsOverviewResponse>(
      `${this.baseUrl}/officiels`,
      { withCredentials: true },
    );
  }

  updateValidityYears(years: ValidityYears): Observable<ValidityYears> {
    const body: UpdateValidityYearsRequest = { validityYears: years };
    return this.http
      .put<UpdateValidityYearsRequest>(
        `${this.baseUrl}/officiels/durees-validite`,
        body,
        { withCredentials: true },
      )
      .pipe(map((r) => r.validityYears));
  }
}
