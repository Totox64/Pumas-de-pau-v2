import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type { AccountDto, UpdateAccountRequest } from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Consommation de `GET/PUT/DELETE /users` (page comptes, bureau-admin). */
@Injectable({ providedIn: 'root' })
export class ComptesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(): Observable<AccountDto[]> {
    return this.http
      .get<{ accounts: AccountDto[] }>(`${this.baseUrl}/users`, {
        withCredentials: true,
      })
      .pipe(map((r) => r.accounts));
  }

  update(id: string, body: UpdateAccountRequest): Observable<AccountDto> {
    return this.http
      .put<{ account: AccountDto }>(`${this.baseUrl}/users/${id}`, body, {
        withCredentials: true,
      })
      .pipe(map((r) => r.account));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/users/${id}`, {
      withCredentials: true,
    });
  }
}
