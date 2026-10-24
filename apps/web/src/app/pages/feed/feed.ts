import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import type {
  SocialNetwork,
  SocialPost,
  SocialPostsResponse,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../../core/auth/api-base-url';
import { Page } from '../../shared/page/page';
import { FeedCarousel } from './feed-carousel';

/**
 * Test page of the social networks relay (`GET /social/posts`, DT-049).
 * Logged-in users only: images still come from Meta's CDN, which DT-049
 * forbids on a public page until they are served from R2 or a proxy.
 */
@Component({
  selector: 'app-feed',
  imports: [Page, DatePipe, FeedCarousel],
  templateUrl: './feed.html',
  styleUrl: './feed.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Feed {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  protected readonly posts = signal<readonly SocialPost[] | null>(null);
  protected readonly failed = signal(false);
  protected readonly networkLabels: Record<SocialNetwork, string> = {
    facebook: 'Facebook',
    instagram: 'Instagram',
  };

  constructor() {
    this.http
      .get<SocialPostsResponse>(`${this.baseUrl}/social/posts`)
      .subscribe({
        next: (response) => this.posts.set(response.posts),
        error: () => this.failed.set(true),
      });
  }
}
