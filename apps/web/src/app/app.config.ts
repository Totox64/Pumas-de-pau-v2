import { DOCUMENT, ViewportScroller } from '@angular/common';
import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withInMemoryScrolling,
} from '@angular/router';
import { appRoutes } from './app.routes';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { provideBrandIcons } from './shared/brand-icons';

// Mirrors `$compact-max` in `shared/styles/_layout.scss`.
const COMPACT_MEDIA_QUERY = '(max-width: 959.98px)';
// The sticky header (`$header-height-*` in `shared/styles/_layout.scss`) plus
// 24 px of air, same as `scroll-padding-top` in `styles.scss`.
const COMPACT_ANCHOR_OFFSET: [number, number] = [0, 88];
const WIDE_ANCHOR_OFFSET: [number, number] = [0, 96];

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Scroll to top on every navigation; enable anchors of the legal pages.
    provideRouter(
      appRoutes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'top',
        anchorScrolling: 'enabled',
      }),
    ),
    // Browser tab title: "Title · <club name>".
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    // Anchors land below the sticky header.
    provideAppInitializer(() => {
      const compact =
        inject(DOCUMENT).defaultView?.matchMedia?.(COMPACT_MEDIA_QUERY);
      inject(ViewportScroller).setOffset(() =>
        compact?.matches ? COMPACT_ANCHOR_OFFSET : WIDE_ANCHOR_OFFSET,
      );
    }),
    provideBrandIcons(),
    provideHttpClient(withFetch()),
  ],
};
