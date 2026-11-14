import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  PasswordResetBody,
  PasswordResetCheckBody,
  PasswordResetCheckResponse,
  PasswordResetRequestBody,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from './api-base-url';

/** Client of the public forgotten-password endpoints (DF-020). */
@Injectable({ providedIn: 'root' })
export class PasswordResetService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** `POST /auth/password-reset/request`: 202 without body, whatever the account. */
  request(email: string): Observable<void> {
    const body: PasswordResetRequestBody = { email };
    return this.http.post<void>(
      `${this.baseUrl}/auth/password-reset/request`,
      body,
      { withCredentials: true },
    );
  }

  /** `POST /auth/password-reset/check`: the account e-mail, or 400 `RESET_LINK_INVALID`. */
  check(token: string): Observable<PasswordResetCheckResponse> {
    const body: PasswordResetCheckBody = { token };
    return this.http.post<PasswordResetCheckResponse>(
      `${this.baseUrl}/auth/password-reset/check`,
      body,
      { withCredentials: true },
    );
  }

  /** `POST /auth/password-reset`: consumes the link and sets the password (204). */
  reset(token: string, newPassword: string): Observable<void> {
    const body: PasswordResetBody = { token, newPassword };
    return this.http.post<void>(`${this.baseUrl}/auth/password-reset`, body, {
      withCredentials: true,
    });
  }
}
