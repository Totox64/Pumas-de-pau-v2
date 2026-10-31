import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { SocialPost } from '@pumas/shared-contracts';
import { SocialPostsApi } from './social-posts-api';

describe('SocialPostsApi', () => {
  let http: HttpTestingController;
  let api: SocialPostsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(SocialPostsApi);
  });

  afterEach(() => http.verify());

  it('latest(3) appelle GET /api/social/posts?limit=3 et renvoie les posts', () => {
    const posts = [{ id: 'p1' }] as unknown as SocialPost[];
    let result: readonly SocialPost[] | undefined;

    api.latest(3).subscribe((value) => (result = value));

    const req = http.expectOne('/api/social/posts?limit=3');
    expect(req.request.method).toBe('GET');
    req.flush({ posts });
    expect(result).toEqual(posts);
  });
});
