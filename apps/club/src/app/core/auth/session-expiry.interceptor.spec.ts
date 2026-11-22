import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import type { UserDto } from '@pumas/shared-contracts';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { InstallationService } from '../pwa/installation.service';
import { authGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { roleGuard } from './role.guard';
import { sessionExpiryInterceptor } from './session-expiry.interceptor';

@Component({ template: '' })
class BlankPage {}

const COACH_USER: UserDto = {
  id: 'u1',
  email: 'coach@pumas.fr',
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  roles: ['coach'],
  diplomas: [],
  parentOfPlayer: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const OTHER_USER: UserDto = {
  ...COACH_USER,
  id: 'u2',
  email: 'other@pumas.fr',
};

const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };
const NO_CONTENT = { status: 204, statusText: 'No Content' };

/** Lets microtasks and pending navigations run. */
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function setup(options: { pushSubscription?: PushSubscription } = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([sessionExpiryInterceptor])),
      provideHttpClientTesting(),
      provideRouter([
        { path: '', component: BlankPage },
        { path: 'profil', component: BlankPage, canActivate: [authGuard] },
        {
          path: 'effectif',
          component: BlankPage,
          canActivate: [roleGuard('coach')],
        },
        { path: 'login', component: BlankPage },
      ]),
      ...(options.pushSubscription
        ? [
            {
              provide: SwPush,
              useValue: {
                isEnabled: true,
                subscription: new BehaviorSubject(options.pushSubscription),
                unsubscribe: vi.fn(async () => undefined),
              },
            },
            {
              provide: InstallationService,
              useValue: {
                plateforme: signal('autre'),
                estInstallee: signal(false),
              },
            },
          ]
        : []),
    ],
  });
  const auth = TestBed.inject(AuthService);
  const httpMock = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const http = TestBed.inject(HttpClient);

  function signIn(user: UserDto = COACH_USER): void {
    auth.login({ email: user.email, password: 'x' }).subscribe();
    httpMock.expectOne('/api/auth/login').flush({ user });
  }

  /** Signs in, then lands on `url` (the guards hydrate once). */
  async function signInAt(url: string): Promise<void> {
    signIn();
    auth.ensureHydrated().subscribe();
    httpMock.expectOne('/api/auth/me').flush({ user: COACH_USER });
    await router.navigateByUrl(url);
    expect(router.url).toBe(url);
  }

  /** Sends `GET /api/x` and returns the error it receives, if any. */
  function send(): { error?: unknown } {
    const outcome: { error?: unknown } = {};
    http.get('/api/x').subscribe({ error: (e) => (outcome.error = e) });
    return outcome;
  }

  return { auth, httpMock, router, signIn, signInAt, send };
}

describe('sessionExpiryInterceptor', () => {
  // `clearLocalSession()`/`logout()` load `PushService` through a dynamic
  // `import()`: preloaded once so that loading fits in a `tick()`.
  beforeAll(async () => {
    await import('../push/push.service');
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('connecté sur /profil : 401 ⇒ session effacée, /login?retour=%2Fprofil, l’appelant reçoit l’erreur', async () => {
    const { auth, httpMock, router, signInAt, send } = setup();
    await signInAt('/profil');

    const outcome = send();
    httpMock.expectOne('/api/x').flush({}, UNAUTHORIZED);
    await tick();

    expect(auth.currentUser()).toBeNull();
    expect(router.url).toBe('/login?retour=%2Fprofil');
    expect(outcome.error).toMatchObject({ status: 401 });
  });

  it('connecté sur une route à rôle : 401 ⇒ retour vers cette route', async () => {
    const { httpMock, router, signInAt, send } = setup();
    await signInAt('/effectif');

    send();
    httpMock.expectOne('/api/x').flush({}, UNAUTHORIZED);
    await tick();

    expect(router.url).toBe('/login?retour=%2Feffectif');
  });

  it('connecté sur / (publique) : 401 ⇒ session effacée, pas de navigation', async () => {
    const { auth, httpMock, router, signInAt, send } = setup();
    await signInAt('/');
    const navigate = vi.spyOn(router, 'navigateByUrl');

    send();
    httpMock.expectOne('/api/x').flush({}, UNAUTHORIZED);
    await tick();

    expect(auth.currentUser()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(router.url).toBe('/');
  });

  it('non connecté : POST /auth/login 401 INVALID_CREDENTIALS ⇒ ni effacement ni navigation', async () => {
    const { auth, httpMock, router } = setup();
    const clear = vi.spyOn(auth, 'clearLocalSession');
    const navigate = vi.spyOn(router, 'navigateByUrl');

    let failed = false;
    auth
      .login({ email: 'x@x.fr', password: 'mauvais' })
      .subscribe({ error: () => (failed = true) });
    httpMock.expectOne('/api/auth/login').flush(
      {
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Identifiants invalides.',
        },
      },
      UNAUTHORIZED,
    );
    await tick();

    expect(failed).toBe(true);
    expect(clear).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('hydratation GET /auth/me 401 ⇒ pas de navigation', async () => {
    const { auth, httpMock, router } = setup();
    const clear = vi.spyOn(auth, 'clearLocalSession');
    const navigate = vi.spyOn(router, 'navigateByUrl');

    auth.ensureHydrated().subscribe();
    httpMock.expectOne('/api/auth/me').flush({}, UNAUTHORIZED);
    await tick();

    expect(clear).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('401 tardif d’une ancienne session après logout + login d’un autre ⇒ le nouvel utilisateur reste connecté', async () => {
    const { auth, httpMock, router, signIn, signInAt, send } = setup();
    await signInAt('/profil');
    send();

    auth.logout().subscribe();
    await tick();
    httpMock.expectOne('/api/auth/logout').flush(null, NO_CONTENT);
    signIn(OTHER_USER);
    const navigate = vi.spyOn(router, 'navigateByUrl');

    httpMock.expectOne('/api/x').flush({}, UNAUTHORIZED);
    await tick();

    expect(auth.currentUser()).toEqual(OTHER_USER);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('401 d’une requête partie avant sessionRenewed() ⇒ utilisateur gardé', async () => {
    const { auth, httpMock, router, signInAt, send } = setup();
    await signInAt('/profil');
    send();

    auth.sessionRenewed();
    httpMock.expectOne('/api/x').flush({}, UNAUTHORIZED);
    await tick();

    expect(auth.currentUser()).toEqual(COACH_USER);
    expect(router.url).toBe('/profil');
  });

  it('deux 401 simultanés ⇒ un seul effacement, une seule navigation', async () => {
    const { auth, httpMock, router, signInAt, send } = setup();
    await signInAt('/profil');
    const clear = vi.spyOn(auth, 'clearLocalSession');
    const navigate = vi.spyOn(router, 'navigateByUrl');

    send();
    send();
    const [first, second] = httpMock.match('/api/x');
    first.flush({}, UNAUTHORIZED);
    second.flush({}, UNAUTHORIZED);
    await tick();

    expect(clear).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('401 pendant logout() (DELETE push sur session révoquée) ⇒ pas de navigation de l’intercepteur', async () => {
    const { auth, httpMock, router, signInAt } = setup({
      pushSubscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/cet-appareil',
      } as PushSubscription,
    });
    await signInAt('/profil');
    const clear = vi.spyOn(auth, 'clearLocalSession');
    const navigate = vi.spyOn(router, 'navigateByUrl');

    auth.logout().subscribe();
    await tick();
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush({}, UNAUTHORIZED);
    await tick();
    httpMock.expectOne('/api/auth/logout').flush(null, NO_CONTENT);
    await tick();

    expect(auth.currentUser()).toBeNull();
    expect(clear).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('erreur non 401 (500) ⇒ rien', async () => {
    const { auth, httpMock, router, signInAt, send } = setup();
    await signInAt('/profil');
    const navigate = vi.spyOn(router, 'navigateByUrl');

    const outcome = send();
    httpMock
      .expectOne('/api/x')
      .flush({}, { status: 500, statusText: 'Server Error' });
    await tick();

    expect(auth.currentUser()).toEqual(COACH_USER);
    expect(navigate).not.toHaveBeenCalled();
    expect(outcome.error).toMatchObject({ status: 500 });
  });
});
