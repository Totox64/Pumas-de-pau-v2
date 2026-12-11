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
import { HELLOASSO_SANDBOX } from '@pumas/helloasso-embed';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';
import { PageMeta } from './core/navigation/page-meta';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { COMPACT_MEDIA_QUERY } from './shared/compact-query';
import { provideBrandIcons } from './shared/brand-icons';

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
    // Meta description and canonical URL follow the route (DT-071).
    provideAppInitializer(() => inject(PageMeta).start()),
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
    // Sandbox HelloAsso host framed under `ng serve` only (DT-055, DT-063).
    { provide: HELLOASSO_SANDBOX, useValue: environment.helloAssoSandbox },
  ],
};
