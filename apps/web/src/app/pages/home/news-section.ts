import { Component, inject, signal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import type { SocialNetwork, SocialPost } from '@pumas/shared-contracts';
import { SocialPostsApi } from '../../core/api/social-posts-api';
import { SITE_DATA } from '../../shared/site-data';
import { pickFeatured } from './featured-post';
import { formatPostDate } from './post-date';

type NewsState =
  | { kind: 'loading' }
  | { kind: 'ok'; main: SocialPost; secondary: readonly SocialPost[] }
  | { kind: 'fallback' };

const NEWS_LIMIT = 3;

@Component({
  selector: 'app-news-section',
  imports: [MatIcon],
  templateUrl: './news-section.html',
  styleUrl: './news-section.scss',
})
export class NewsSection {
  protected readonly data = inject(SITE_DATA);
  protected readonly state = signal<NewsState>({ kind: 'loading' });
  protected readonly networkLabels: Record<SocialNetwork, string> = {
    facebook: 'Voir sur Facebook',
    instagram: 'Voir sur Instagram',
  };
  protected readonly formatDate = formatPostDate;

  constructor() {
    inject(SocialPostsApi)
      .latest(NEWS_LIMIT)
      .subscribe({
        next: (posts) => {
          const featured = pickFeatured(posts);
          this.state.set(
            featured ? { kind: 'ok', ...featured } : { kind: 'fallback' },
          );
        },
        error: () => this.state.set({ kind: 'fallback' }),
      });
  }

  protected primaryLink(post: SocialPost): string {
    return post.links[0].permalink;
  }
}
