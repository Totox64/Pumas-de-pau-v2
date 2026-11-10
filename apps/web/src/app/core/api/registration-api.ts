import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  PublicRegistrationDocumentsResponse,
  PublicRegistrationDto,
} from '@pumas/shared-contracts';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api-base-url';

@Injectable({ providedIn: 'root' })
export class RegistrationApi {
  private readonly http = inject(HttpClient);

  registration(): Observable<PublicRegistrationDto> {
    return this.http.get<PublicRegistrationDto>(
      `${API_BASE_URL}/public/registration`,
    );
  }

  documents(): Observable<PublicRegistrationDocumentsResponse> {
    return this.http.get<PublicRegistrationDocumentsResponse>(
      `${API_BASE_URL}/public/registration/documents`,
    );
  }
}
