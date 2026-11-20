import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  AccountDto,
  HeldDiplomaDto,
  PasswordResetLinkResponse,
  UpdateAccountRequest,
  UpdateDiplomasRequest,
  UsersListResponse,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of `GET/PUT/DELETE /users` (accounts page, bureau-admin), of `PUT /users/:id/diplomas`, of `POST /users/:id/password-reset-link`, of `DELETE /users/:id/password-reset-request` and of `PUT/DELETE /users/:id/parents/:parentId`. */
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

  /** `POST /users/:id/password-reset-link` (bureau-admin): replaces any
   * previous link of the account and clears its pending request. The plain
   * token exists only in this response: it is never stored nor logged. */
  createPasswordResetLink(id: string): Observable<PasswordResetLinkResponse> {
    return this.http.post<PasswordResetLinkResponse>(
      `${this.baseUrl}/users/${id}/password-reset-link`,
      null,
      { withCredentials: true },
    );
  }

  /** `DELETE /users/:id/password-reset-request` (bureau-admin): dismisses the
   * account's pending request without creating a link; a link still valid
   * stays valid. */
  dismissPasswordResetRequest(id: string): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/users/${id}/password-reset-request`,
      { withCredentials: true },
    );
  }

  /** `PUT /users/:id/parents/:parentId` (bureau-admin, idempotent): links a
   * parent to the minor `childId`; renders the child account. */
  linkParent(childId: string, parentId: string): Observable<AccountDto> {
    return this.http
      .put<{ account: AccountDto }>(
        `${this.baseUrl}/users/${childId}/parents/${parentId}`,
        null,
        { withCredentials: true },
      )
      .pipe(map((r) => r.account));
  }

  /** `DELETE /users/:id/parents/:parentId` (bureau-admin, idempotent):
   * unlinks the parent; renders the child account. */
  unlinkParent(childId: string, parentId: string): Observable<AccountDto> {
    return this.http
      .delete<{ account: AccountDto }>(
        `${this.baseUrl}/users/${childId}/parents/${parentId}`,
        { withCredentials: true },
      )
      .pipe(map((r) => r.account));
  }
}
