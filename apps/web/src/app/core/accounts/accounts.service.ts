import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  AccountDto,
  HeldDiplomaDto,
  UpdateAccountRequest,
  UpdateDiplomasRequest,
  UsersListResponse,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of `GET/PUT/DELETE /users` (accounts page, bureau-admin) and of `PUT /users/:id/diplomas`. */
@Injectable({ providedIn: 'root' })
export class AccountsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** `GET /users` (bureau-admin). */
  list(): Observable<UsersListResponse> {
    return this.http.get<UsersListResponse>(`${this.baseUrl}/users`, {
      withCredentials: true,
    });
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

  /** `PUT /users/:id/diplomas`: only write path for diplomas and their obtained dates (bureau-admin, or officiel-admin within its scope). */
  updateDiplomas(
    id: string,
    diplomas: readonly HeldDiplomaDto[],
  ): Observable<HeldDiplomaDto[]> {
    const body: UpdateDiplomasRequest = { diplomas };
    return this.http
      .put<{ diplomas: HeldDiplomaDto[] }>(
        `${this.baseUrl}/users/${id}/diplomas`,
        body,
        { withCredentials: true },
      )
      .pipe(map((r) => r.diplomas));
  }
}
