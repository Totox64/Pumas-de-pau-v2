import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { ShopDto } from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * The club's current HelloAsso shop (`GET /api/shop`, DT-057). The call
 * carries the session cookie; the server checks that the account holds a
 * role.
 */
@Injectable({ providedIn: 'root' })
export class ShopService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  current(): Observable<ShopDto> {
    return this.http.get<ShopDto>(`${this.baseUrl}/shop`, {
      withCredentials: true,
    });
  }
}
