import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { SocialPost, SocialPostsResponse } from '@pumas/shared-contracts';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from './api-base-url';

@Injectable({ providedIn: 'root' })
export class SocialPostsApi {
  private readonly http = inject(HttpClient);

  latest(limit: number): Observable<readonly SocialPost[]> {
    return this.http
      .get<SocialPostsResponse>(`${API_BASE_URL}/social/posts?limit=${limit}`)
      .pipe(map((response) => response.posts));
  }
}
