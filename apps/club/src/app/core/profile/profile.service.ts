import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  ChangePasswordRequest,
  ProfileDto,
  ProfileResponse,
  UpdateProfileRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of the self-service profile endpoints (`/profil`). */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** `GET /profil`: the signed-in user's own profile. */
  get(): Observable<ProfileDto> {
    return this.http
      .get<ProfileResponse>(`${this.baseUrl}/profil`, {
        withCredentials: true,
      })
      .pipe(map((r) => r.profile));
  }

  /** `PUT /profil`: full replacement of the editable profile fields. */
  update(body: UpdateProfileRequest): Observable<ProfileDto> {
    return this.http
      .put<ProfileResponse>(`${this.baseUrl}/profil`, body, {
        withCredentials: true,
      })
      .pipe(map((r) => r.profile));
  }

  /** `PUT /profil/mot-de-passe`: other sessions are revoked server side. */
  changePassword(body: ChangePasswordRequest): Observable<void> {
    return this.http.put<void>(`${this.baseUrl}/profil/mot-de-passe`, body, {
      withCredentials: true,
    });
  }
}
