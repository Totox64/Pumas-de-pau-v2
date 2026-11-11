import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { PublicShopDto } from '@pumas/shared-contracts';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api-base-url';

@Injectable({ providedIn: 'root' })
export class ShopApi {
  private readonly http = inject(HttpClient);

  current(): Observable<PublicShopDto> {
    return this.http.get<PublicShopDto>(`${API_BASE_URL}/public/shop`);
  }
}
