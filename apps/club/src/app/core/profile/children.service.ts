import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import type {
  ChangeChildEmailRequest,
  ChildDto,
  ChildIdentityRequest,
  ChildResponse,
  GiveChildAccessRequest,
  RemoveChildAccessRequest,
  UpdateChildRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';

/** Client of the parent's child-account endpoints (`/profil/enfants`). */
@Injectable({ providedIn: 'root' })
export class ChildrenService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  private get url(): string {
    return `${this.baseUrl}/profil/enfants`;
  }

  /** `POST /profil/enfants`: creates a minor child account without access. */
  create(body: ChildIdentityRequest): Observable<ChildDto> {
    return this.http
      .post<ChildResponse>(this.url, body, { withCredentials: true })
      .pipe(map((r) => r.child));
  }

  /** `PUT /profil/enfants/:id`: corrects the child's identity and contact details. */
  update(id: string, body: UpdateChildRequest): Observable<ChildDto> {
    return this.http
      .put<ChildResponse>(`${this.url}/${id}`, body, { withCredentials: true })
      .pipe(map((r) => r.child));
  }

  /** `DELETE /profil/enfants/:id`: deletes the child's account. */
  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`, {
      withCredentials: true,
    });
  }

  /**
   * `PUT /profil/enfants/:id/acces`: gives the child their own login. `null`
   * on 204: the child is an adult, their parent links are gone.
   */
  giveAccess(
    id: string,
    body: GiveChildAccessRequest,
  ): Observable<ChildDto | null> {
    return this.http
      .put<ChildResponse | null>(`${this.url}/${id}/acces`, body, {
        withCredentials: true,
        observe: 'response',
      })
      .pipe(
        map((r: HttpResponse<ChildResponse | null>) => r.body?.child ?? null),
      );
  }

  /** `PUT /profil/enfants/:id/email`: changes the email of a child's login. */
  changeEmail(id: string, body: ChangeChildEmailRequest): Observable<ChildDto> {
    return this.http
      .put<ChildResponse>(`${this.url}/${id}/email`, body, {
        withCredentials: true,
      })
      .pipe(map((r) => r.child));
  }

  /** `DELETE /profil/enfants/:id/acces`: removes the child's login. */
  removeAccess(
    id: string,
    body: RemoveChildAccessRequest,
  ): Observable<ChildDto> {
    return this.http
      .delete<ChildResponse>(`${this.url}/${id}/acces`, {
        body,
        withCredentials: true,
      })
      .pipe(map((r) => r.child));
  }
}
