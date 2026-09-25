import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  AccountDto,
  DiplomaCode,
  UpdateAccountRequest,
  UpdateDiplomasRequest,
  UsersListResponse,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Consommation de `GET/PUT/DELETE /users` (page comptes, bureau-admin et officiel-admin). */
@Injectable({ providedIn: 'root' })
export class ComptesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  /** `GET /users`, projeté par le serveur selon l'appelant (`scope: 'all'` bureau-admin, `'officiels'` officiel-admin). */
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

  /** Seul chemin d'écriture des diplômes (bureau-admin ou officiel-admin). */
  updateDiplomas(
    id: string,
    diplomas: readonly DiplomaCode[],
  ): Observable<DiplomaCode[]> {
    const body: UpdateDiplomasRequest = { diplomas };
    return this.http
      .put<{ diplomas: DiplomaCode[] }>(
        `${this.baseUrl}/users/${id}/diplomas`,
        body,
        { withCredentials: true },
      )
      .pipe(map((r) => r.diplomas));
  }
}
