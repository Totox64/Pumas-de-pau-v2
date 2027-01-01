import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import {
  provideHttpClient,
  withInterceptors,
  withXhr,
} from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import {
  TitleStrategy,
  provideRouter,
  withRouterConfig,
} from '@angular/router';
import { HELLOASSO_SANDBOX } from '@pumas/helloasso-embed';
import { environment } from '../environments/environment';
import { ROUTER_OPTIONS, appRoutes } from './app.routes';
import { sessionExpiryInterceptor } from './core/auth/session-expiry.interceptor';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { LOAD_PUSH_AUTO_ENABLE } from './core/push/push-login-trigger';
import { LOAD_UPDATE_PROMPT } from './core/pwa/app-update.service';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withRouterConfig(ROUTER_OPTIONS)),
    // Page title (compact bar + tab). `useExisting`: the router and the shell
    // share the same `providedIn: 'root'` instance.
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    // XHR backend, not Angular's default fetch one: only XHR reports the
    // progress of a file upload (Kanban). The service worker (PWA, DT-009)
    // intercepts the requests of both. The interceptor applies the single
    // lost-session rule (DT-048).
    provideHttpClient(withXhr(), withInterceptors([sessionExpiryInterceptor])),
    provideAnimationsAsync(),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    {
      provide: LOAD_UPDATE_PROMPT,
      useValue: () => import('./shared/update-prompt/update-prompt'),
    },
    {
      provide: LOAD_PUSH_AUTO_ENABLE,
      useValue: () => import('./shared/push-prompts/push-auto-enable'),
    },
    // Sandbox HelloAsso host framed under `ng serve` only (DT-055, DT-063).
    { provide: HELLOASSO_SANDBOX, useValue: environment.helloAssoSandbox },
  ],
};
