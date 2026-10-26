import { DOCUMENT, ViewportScroller } from '@angular/common';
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
    // Browser tab title: "Title · Pumas de Pau".
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    // Anchors land below the sticky compact header (64 px) with some air.
    provideAppInitializer(() => {
      const compact = inject(DOCUMENT).defaultView?.matchMedia?.(
        '(max-width: 959.98px)',
      );
      inject(ViewportScroller).setOffset(() =>
        compact?.matches ? [0, 88] : [0, 24],
      );
    }),
  ],
};
