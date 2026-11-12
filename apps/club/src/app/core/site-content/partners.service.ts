import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  PartnerDto,
  PartnerGroupKey,
  PartnerMoveDirection,
  PartnerResponse,
  PartnersResponse,
} from '@pumas/shared-contracts';
import { map, type Observable } from 'rxjs';
import { API_BASE_URL } from '../auth/api-base-url';

/** Fields of a partner sent on create and update. */
export interface PartnerInput {
  readonly name: string;
  readonly url: string;
  readonly group: PartnerGroupKey;
  /** Required on create, optional on update. */
  readonly logo?: File;
}

/**
 * Bureau-admin management of the site partners (DT-058), under
 * `/api/partners`. Create and update are `multipart/form-data`; calls carry
 * the session cookie, the server checks the `bureau-admin` role.
 */
@Injectable({ providedIn: 'root' })
export class PartnersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  list(): Observable<PartnerDto[]> {
    return this.http
      .get<PartnersResponse>(this.collectionUrl(), { withCredentials: true })
      .pipe(map((response) => [...response.partners]));
  }

  create(input: PartnerInput): Observable<PartnerDto> {
    return this.http
      .post<PartnerResponse>(this.collectionUrl(), partnerForm(input), {
        withCredentials: true,
      })
      .pipe(map((response) => response.partner));
  }

  update(id: string, input: PartnerInput): Observable<PartnerDto> {
    return this.http
      .put<PartnerResponse>(this.partnerUrl(id), partnerForm(input), {
        withCredentials: true,
      })
      .pipe(map((response) => response.partner));
  }

  /** Swaps the partner with its neighbour; answers the whole reordered list. */
  move(id: string, direction: PartnerMoveDirection): Observable<PartnerDto[]> {
    return this.http
      .post<PartnersResponse>(
        `${this.partnerUrl(id)}/move`,
        { direction },
        { withCredentials: true },
      )
      .pipe(map((response) => [...response.partners]));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(this.partnerUrl(id), {
      withCredentials: true,
    });
  }

  /** /api/public/partners/logos/<encoded file name>. */
  logoSrc(fileName: string): string {
    return `${this.baseUrl}/public/partners/logos/${encodeURIComponent(fileName)}`;
  }

  private collectionUrl(): string {
    return `${this.baseUrl}/partners`;
  }

  private partnerUrl(id: string): string {
    return `${this.collectionUrl()}/${encodeURIComponent(id)}`;
  }
}

/**
 * Built field by field: a `logo` part only when a file was chosen. An empty
 * file part (as `new FormData(form)` makes from an empty input) would be
 * taken by the Worker for a logo and refused.
 */
function partnerForm(input: PartnerInput): FormData {
  const body = new FormData();
  body.append('name', input.name);
  body.append('url', input.url);
  body.append('group', input.group);
  if (input.logo) body.append('logo', input.logo);
  return body;
}
