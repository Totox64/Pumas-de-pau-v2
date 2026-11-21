import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TitleStrategy, provideRouter } from '@angular/router';
import { HELLOASSO_SANDBOX } from '@pumas/helloasso-embed';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';
import { sessionExpiryInterceptor } from './core/auth/session-expiry.interceptor';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { LOAD_PUSH_AUTO_ENABLE } from './core/push/push-login-trigger';
import { LOAD_UPDATE_PROMPT } from './core/pwa/app-update.service';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    // Page title (compact bar + tab). `useExisting`: the router and the shell
    // share the same `providedIn: 'root'` instance.
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    // Default XHR backend (no `withFetch()`): the service worker (PWA,
    // DT-009) intercepts network requests at the browser level through the
    // `fetch` event, whatever mechanism `HttpClient` uses — `withFetch()`
    // brings no functional gain here, while its fetch backend bundle has a
    // cost (tight budget, DT-022). The interceptor applies the single
    // lost-session rule (DT-048).
    provideHttpClient(withInterceptors([sessionExpiryInterceptor])),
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
