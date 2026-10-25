import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  CLUB_TIME_ZONE,
  type SocialNetwork,
  type SocialPost,
  type SocialPostsResponse,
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
  imports: [Page, FeedCarousel],
  templateUrl: './feed.html',
  styleUrl: './feed.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Feed {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  protected readonly posts = signal<readonly SocialPost[] | null>(null);
  protected readonly failed = signal(false);
  /** "24 oct. 2026, 16:24", club time, like the rest of the app. */
  private readonly dateFormat = new Intl.DateTimeFormat('fr-FR', {
    timeZone: CLUB_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  protected formatDate(iso: string): string {
    return this.dateFormat.format(new Date(iso));
  }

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
