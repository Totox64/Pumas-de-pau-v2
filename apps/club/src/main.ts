import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { AuthService } from './app/core/auth/auth.service';
import { PushLoginTrigger } from './app/core/push/push-login-trigger';
import { AppUpdateService } from './app/core/pwa/app-update.service';

bootstrapApplication(App, appConfig)
  .then((appRef) => {
    // Hydrates the session once, on the real bootstrap (US-001): outside the
    // test DI (never run by the specs, see the AuthService decision: no
    // self-hydration in the constructor/APP_INITIALIZER, so as not to pollute
    // the TestBeds reusing `appConfig.providers`). Covers the nominal case
    // (direct load of the app); `roleGuard` takes over for a direct deep link
    // to a protected route before this hydration has finished. An open session
    // then registers this device for push again, silently (DF-008).
    const pushTrigger = appRef.injector.get(PushLoginTrigger);
    appRef.injector
      .get(AuthService)
      .ensureHydrated()
      .subscribe((user) => pushTrigger.onSessionHydrated(user));
    appRef.injector.get(AppUpdateService).start();
  })
  .catch((err) => console.error(err));
