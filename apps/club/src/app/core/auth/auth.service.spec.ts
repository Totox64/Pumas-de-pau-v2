import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import type { UserDto } from '@pumas/shared-contracts';
import { BehaviorSubject, NEVER } from 'rxjs';
import { vi } from 'vitest';
import { InstallationService } from '../pwa/installation.service';
import { CLOSE_DISPLAYED_NOTIFICATIONS } from '../push/displayed-notifications';
import { UNSUBSCRIBE_TIMEOUT_MS } from '../push/push.service';
import { AuthService, LOGOUT_UNSUBSCRIBE_BUDGET_MS } from './auth.service';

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

function setup(): {
  service: AuthService;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(AuthService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('AuthService', () => {
  afterEach(() => {
    // Each test must consume its own pending requests.
  });

  it('démarre non authentifié, aucun rôle', () => {
    const { service, httpMock } = setup();

    expect(service.currentUser()).toBeNull();
    expect(service.roles()).toEqual([]);
    expect(service.isAuthenticated()).toBe(false);

    httpMock.verify();
  });

  describe('register()', () => {
    it('POST /auth/register avec identité + identifiants, ne connecte pas automatiquement', () => {
      const { service, httpMock } = setup();

      let result: UserDto | undefined;
      service
        .register({
          email: 'joueur@pumas.fr',
          password: 'motdepasse123',
          firstName: 'Julien',
          lastName: 'Aguirre',
          birthDate: '1998-03-14',
        })
        .subscribe((user) => (result = user));

      const req = httpMock.expectOne('/api/auth/register');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        email: 'joueur@pumas.fr',
        password: 'motdepasse123',
        firstName: 'Julien',
        lastName: 'Aguirre',
        birthDate: '1998-03-14',
      });
      expect(req.request.withCredentials).toBe(true);
      req.flush(
        {
          user: {
            id: 'u2',
            email: 'joueur@pumas.fr',
            firstName: 'Julien',
            lastName: 'Aguirre',
            birthDate: '1998-03-14',
            roles: [],
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        },
        { status: 201, statusText: 'Created' },
      );

      expect(result?.email).toBe('joueur@pumas.fr');
      // No auto-login: the session state stays unchanged.
      expect(service.currentUser()).toBeNull();

      httpMock.verify();
    });
  });

  describe('login()', () => {
    it('POST /auth/login et met à jour la session en cas de succès', () => {
      const { service, httpMock } = setup();

      let result: UserDto | undefined;
      service
        .login({ email: 'coach@pumas.fr', password: 'motdepasse123' })
        .subscribe((user) => (result = user));

      const req = httpMock.expectOne('/api/auth/login');
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBe(true);
      req.flush({ user: COACH_USER });

      expect(result).toEqual(COACH_USER);
      expect(service.currentUser()).toEqual(COACH_USER);
      expect(service.roles()).toEqual(['coach']);
      expect(service.isAuthenticated()).toBe(true);

      httpMock.verify();
    });

    it("laisse la session inchangée en cas d'identifiants invalides", () => {
      const { service, httpMock } = setup();

      let failed = false;
      service.login({ email: 'x@x.fr', password: 'mauvais' }).subscribe({
        error: () => (failed = true),
      });

      const req = httpMock.expectOne('/api/auth/login');
      req.flush(
        {
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Identifiants invalides.',
          },
        },
        { status: 401, statusText: 'Unauthorized' },
      );

      expect(failed).toBe(true);
      expect(service.currentUser()).toBeNull();

      httpMock.verify();
    });
  });

  // `logout()`/`clearLocalSession()` load `PushService` through a dynamic
  // `import()`: the module is preloaded once so that loading fits in a
  // `tick()`.
  beforeAll(async () => {
    await import('../push/push.service');
  });

  /** Lets microtasks run (prior asynchronous unsubscription). */
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));

  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/cet-appareil',
  } as PushSubscription;

  /** Real `PushService` on a fake `SwPush` (browser state). */
  function setupLogout(
    options: {
      isEnabled?: boolean;
      subscription?: PushSubscription | null;
    } = {},
  ) {
    const order: string[] = [];
    const swPush = {
      isEnabled: options.isEnabled ?? true,
      subscription: new BehaviorSubject<PushSubscription | null>(
        options.subscription ?? null,
      ),
      unsubscribe: vi.fn(async () => {
        order.push('unsubscribe');
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SwPush, useValue: swPush },
        {
          provide: InstallationService,
          useValue: {
            plateforme: signal('autre'),
            estInstallee: signal(false),
          },
        },
      ],
    });
    const service = TestBed.inject(AuthService);
    service['userSignal'].set(COACH_USER);
    return {
      service,
      httpMock: TestBed.inject(HttpTestingController),
      swPush,
      order,
    };
  }

  describe('logout()', () => {
    it('POST /auth/logout et efface la session locale', async () => {
      const { service, httpMock } = setupLogout();

      let completed = false;
      service.logout().subscribe({ complete: () => (completed = true) });
      await tick();

      const req = httpMock.expectOne('/api/auth/logout');
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBe(true);
      req.flush(null, { status: 204, statusText: 'No Content' });

      expect(completed).toBe(true);
      expect(service.currentUser()).toBeNull();
      expect(service.roles()).toEqual([]);

      httpMock.verify();
    });

    it('appareil abonné : DELETE de l’abonnement, puis désabonnement navigateur, puis /auth/logout', async () => {
      const { service, httpMock, swPush, order } = setupLogout({
        subscription,
      });

      service.logout().subscribe();
      await tick();

      // Session still valid: the DELETE goes out BEFORE the logout.
      httpMock.expectNone('/api/auth/logout');
      const unsubscribeRequest = httpMock.expectOne({
        method: 'DELETE',
        url: '/api/push/abonnement',
      });
      expect(unsubscribeRequest.request.body).toEqual({
        endpoint: subscription.endpoint,
      });
      order.push('delete');
      unsubscribeRequest.flush(null, { status: 204, statusText: 'No Content' });
      await tick();

      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      const logoutRequest = httpMock.expectOne('/api/auth/logout');
      order.push('logout');
      logoutRequest.flush(null, { status: 204, statusText: 'No Content' });

      await tick();

      // Local state is cleared without a second unsubscription (already done).
      expect(order).toEqual(['delete', 'unsubscribe', 'logout']);
      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      expect(service.currentUser()).toBeNull();
      httpMock.verify();
    });

    it('échec du désabonnement push : la déconnexion a quand même lieu', async () => {
      const { service, httpMock, swPush } = setupLogout({ subscription });
      swPush.unsubscribe.mockRejectedValue(new Error('SW indisponible'));

      let completed = false;
      service.logout().subscribe({ complete: () => (completed = true) });
      await tick();
      httpMock
        .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
        .flush(null, { status: 500, statusText: 'Server Error' });
      await tick();

      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 204, statusText: 'No Content' });
      expect(completed).toBe(true);
      expect(service.currentUser()).toBeNull();
    });

    it('aucun abonnement sur cet appareil : pas de DELETE', async () => {
      const { service, httpMock, swPush } = setupLogout();

      service.logout().subscribe();
      await tick();

      httpMock.expectNone('/api/push/abonnement');
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 204, statusText: 'No Content' });
      expect(service.currentUser()).toBeNull();
    });

    it('SwPush non fourni (service worker absent) : déconnexion normale', async () => {
      const { service, httpMock } = setup();
      service['userSignal'].set(COACH_USER);

      service.logout().subscribe();
      await tick();

      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 204, statusText: 'No Content' });
      expect(service.currentUser()).toBeNull();
    });

    it('garde la session locale si l’appel échoue (la session serveur peut survivre)', async () => {
      const { service, httpMock } = setup();
      service['userSignal'].set(COACH_USER);

      service.logout().subscribe({ error: () => undefined });
      await tick();
      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 500, statusText: 'Server Error' });

      expect(service.currentUser()).toEqual(COACH_USER);
      httpMock.verify();
    });
    describe('attente du désabonnement bornée par un budget global', () => {
      afterEach(() => vi.useRealTimers());

      it('abonnement jamais lu (SW pas prêt) : /auth/logout part au bout du budget', async () => {
        vi.useFakeTimers();
        const { service, httpMock, swPush } = setupLogout();
        (swPush as { subscription: unknown }).subscription = NEVER;

        service.logout().subscribe();
        await vi.advanceTimersByTimeAsync(LOGOUT_UNSUBSCRIBE_BUDGET_MS - 1);
        httpMock.expectNone('/api/auth/logout');

        await vi.advanceTimersByTimeAsync(1);
        httpMock
          .expectOne('/api/auth/logout')
          .flush(null, { status: 204, statusText: 'No Content' });
        expect(service.currentUser()).toBeNull();
      });

      it('DELETE sans réponse : /auth/logout part au bout du budget, le navigateur est désabonné ensuite', async () => {
        vi.useFakeTimers();
        const { service, httpMock, swPush } = setupLogout({
          subscription,
        });

        service.logout().subscribe();
        await vi.advanceTimersByTimeAsync(0);
        httpMock.expectOne({ method: 'DELETE', url: '/api/push/abonnement' });
        await vi.advanceTimersByTimeAsync(LOGOUT_UNSUBSCRIBE_BUDGET_MS - 1);
        httpMock.expectNone('/api/auth/logout');

        await vi.advanceTimersByTimeAsync(1);
        httpMock
          .expectOne('/api/auth/logout')
          .flush(null, { status: 204, statusText: 'No Content' });
        expect(service.currentUser()).toBeNull();

        // Outside the logout path, the unsubscription runs to completion.
        await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);
        expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('clearLocalSession()', () => {
    it('efface l’état local sans appel serveur ni ré-hydratation', () => {
      const { service, httpMock } = setup();
      service['userSignal'].set(COACH_USER);

      service.clearLocalSession();

      expect(service.currentUser()).toBeNull();
      let result: UserDto | null | undefined;
      service.ensureHydrated().subscribe((user) => (result = user));
      expect(result).toBeNull();
      httpMock.verify();
    });

    it('désabonne localement cet appareil (DF-008), sans DELETE : la session serveur est déjà révoquée', async () => {
      const { service, httpMock, swPush } = setupLogout({ subscription });

      service.clearLocalSession();
      // Immediate clearing, without waiting for the unsubscription.
      expect(service.currentUser()).toBeNull();
      await tick();

      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      httpMock.expectNone('/api/push/abonnement');
      httpMock.verify();
    });

    it('désabonnement local en échec : sans effet sur l’effacement', async () => {
      const { service, swPush } = setupLogout({ subscription });
      swPush.unsubscribe.mockRejectedValue(new Error('SW indisponible'));

      expect(() => service.clearLocalSession()).not.toThrow();
      await tick();

      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      expect(service.currentUser()).toBeNull();
    });
  });

  describe('sessionMarker()', () => {
    function signIn(service: AuthService, httpMock: HttpTestingController) {
      service.login({ email: 'coach@pumas.fr', password: 'x' }).subscribe();
      httpMock.expectOne('/api/auth/login').flush({ user: COACH_USER });
    }

    it('change après un login réussi', () => {
      const { service, httpMock } = setup();
      const before = service.sessionMarker();

      signIn(service, httpMock);

      expect(service.sessionMarker()).not.toBe(before);
      httpMock.verify();
    });

    it('inchangé après un login en échec', () => {
      const { service, httpMock } = setup();
      const before = service.sessionMarker();

      service
        .login({ email: 'x@x.fr', password: 'mauvais' })
        .subscribe({ error: () => undefined });
      httpMock
        .expectOne('/api/auth/login')
        .flush({}, { status: 401, statusText: 'Unauthorized' });

      expect(service.sessionMarker()).toBe(before);
      httpMock.verify();
    });

    it('change après logout()', async () => {
      const { service, httpMock } = setup();
      signIn(service, httpMock);
      const before = service.sessionMarker();

      service.logout().subscribe();
      await tick();
      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 204, statusText: 'No Content' });

      expect(service.sessionMarker()).not.toBe(before);
      httpMock.verify();
    });

    it('change après clearLocalSession()', () => {
      const { service, httpMock } = setup();
      signIn(service, httpMock);
      const before = service.sessionMarker();

      service.clearLocalSession();

      expect(service.sessionMarker()).not.toBe(before);
    });

    it('change après sessionRenewed(), sans toucher l’utilisateur', () => {
      const { service, httpMock } = setup();
      signIn(service, httpMock);
      const before = service.sessionMarker();

      service.sessionRenewed();

      expect(service.sessionMarker()).not.toBe(before);
      expect(service.currentUser()).toEqual(COACH_USER);
    });
  });

  describe('isClosing()', () => {
    it('vrai pendant l’étape push de logout(), faux une fois la déconnexion réussie', async () => {
      const { service, httpMock } = setupLogout({ subscription });
      expect(service.isClosing()).toBe(false);

      service.logout().subscribe();
      expect(service.isClosing()).toBe(true);
      await tick();
      const unsubscribeRequest = httpMock.expectOne({
        method: 'DELETE',
        url: '/api/push/abonnement',
      });
      expect(service.isClosing()).toBe(true);
      unsubscribeRequest.flush(null, { status: 204, statusText: 'No Content' });
      await tick();
      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 204, statusText: 'No Content' });

      expect(service.isClosing()).toBe(false);
      httpMock.verify();
    });

    it('faux une fois la déconnexion en échec', async () => {
      const { service, httpMock } = setup();
      service['userSignal'].set(COACH_USER);

      service.logout().subscribe({ error: () => undefined });
      await tick();
      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 500, statusText: 'Server Error' });

      expect(service.isClosing()).toBe(false);
      httpMock.verify();
    });
  });

  describe('ensureHydrated()', () => {
    it('GET /auth/me et hydrate la session courante en cas de succès', () => {
      const { service, httpMock } = setup();

      let result: UserDto | null | undefined;
      service.ensureHydrated().subscribe((user) => (result = user));

      const req = httpMock.expectOne('/api/auth/me');
      expect(req.request.method).toBe('GET');
      expect(req.request.withCredentials).toBe(true);
      req.flush({ user: COACH_USER });

      expect(result).toEqual(COACH_USER);
      expect(service.currentUser()).toEqual(COACH_USER);

      httpMock.verify();
    });

    it('résout à `null` sans lever quand le serveur répond 401 (non connecté)', () => {
      const { service, httpMock } = setup();

      let result: UserDto | null | undefined = undefined;
      let errored = false;
      service.ensureHydrated().subscribe({
        next: (user) => (result = user),
        error: () => (errored = true),
      });

      const req = httpMock.expectOne('/api/auth/me');
      req.flush(
        { error: { code: 'UNAUTHENTICATED', message: 'Non connecté.' } },
        { status: 401, statusText: 'Unauthorized' },
      );

      expect(errored).toBe(false);
      expect(result).toBeNull();
      expect(service.currentUser()).toBeNull();

      httpMock.verify();
    });

    describe('notifications encore affichées (DT-065)', () => {
      function setupWithClose(close: () => Promise<void>) {
        const closeNotifications = vi.fn(close);
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            {
              provide: CLOSE_DISPLAYED_NOTIFICATIONS,
              useValue: closeNotifications,
            },
          ],
        });
        return {
          service: TestBed.inject(AuthService),
          httpMock: TestBed.inject(HttpTestingController),
          closeNotifications,
        };
      }

      it('401 (aucune session sur l’appareil) : ferme les notifications affichées', () => {
        const { service, httpMock, closeNotifications } = setupWithClose(() =>
          Promise.resolve(),
        );

        service.ensureHydrated().subscribe();
        httpMock
          .expectOne('/api/auth/me')
          .flush(null, { status: 401, statusText: 'Unauthorized' });

        expect(closeNotifications).toHaveBeenCalledOnce();
        httpMock.verify();
      });

      it.each<[string, number]>([
        ['réseau injoignable', 0],
        ['erreur serveur', 500],
      ])(
        '%s : ne ferme rien (la session peut être valide)',
        (_label, status) => {
          const { service, httpMock, closeNotifications } = setupWithClose(() =>
            Promise.resolve(),
          );

          service.ensureHydrated().subscribe();
          httpMock
            .expectOne('/api/auth/me')
            .flush(null, { status, statusText: 'Error' });

          expect(closeNotifications).not.toHaveBeenCalled();
          httpMock.verify();
        },
      );

      it('session valide : ne ferme rien', () => {
        const { service, httpMock, closeNotifications } = setupWithClose(() =>
          Promise.resolve(),
        );

        service.ensureHydrated().subscribe();
        httpMock.expectOne('/api/auth/me').flush({ user: COACH_USER });

        expect(closeNotifications).not.toHaveBeenCalled();
      });

      it.each<[string, () => Promise<void>]>([
        ['rejet', () => Promise.reject(new Error('SW indisponible'))],
        [
          'exception',
          () => {
            throw new Error('SW indisponible');
          },
        ],
      ])(
        'fermeture en échec (%s) : résout quand même à `null`, sans lever',
        async (_label, failure) => {
          const { service, httpMock, closeNotifications } =
            setupWithClose(failure);

          let result: UserDto | null | undefined = undefined;
          let errored = false;
          service.ensureHydrated().subscribe({
            next: (user) => (result = user),
            error: () => (errored = true),
          });
          httpMock
            .expectOne('/api/auth/me')
            .flush(null, { status: 401, statusText: 'Unauthorized' });
          await new Promise((resolve) => setTimeout(resolve, 0));

          expect(closeNotifications).toHaveBeenCalledOnce();
          expect(errored).toBe(false);
          expect(result).toBeNull();
        },
      );
    });

    it('est idempotent : ne déclenche qu’une seule requête HTTP même appelé plusieurs fois', () => {
      const { service, httpMock } = setup();

      service.ensureHydrated().subscribe();
      service.ensureHydrated().subscribe();

      const req = httpMock.expectOne('/api/auth/me');
      req.flush({ user: COACH_USER });

      let laterResult: UserDto | null | undefined;
      service.ensureHydrated().subscribe((user) => (laterResult = user));
      expect(laterResult).toEqual(COACH_USER);

      httpMock.verify();
    });
  });

  describe('refresh()', () => {
    it('relaunches GET /auth/me after ensureHydrated() resolved, updates the user and the cache', () => {
      const { service, httpMock } = setup();
      service.ensureHydrated().subscribe();
      httpMock.expectOne('/api/auth/me').flush({ user: COACH_USER });

      let result: UserDto | null | undefined;
      service.refresh().subscribe((user) => (result = user));
      const req = httpMock.expectOne('/api/auth/me');
      expect(req.request.method).toBe('GET');
      expect(req.request.withCredentials).toBe(true);
      req.flush({ user: { ...COACH_USER, email: 'new@pumas.fr' } });

      expect(result?.email).toBe('new@pumas.fr');
      expect(service.currentUser()?.email).toBe('new@pumas.fr');

      let replayed: UserDto | null | undefined;
      service.ensureHydrated().subscribe((user) => (replayed = user));
      expect(replayed?.email).toBe('new@pumas.fr');
      httpMock.verify();
    });

    it('resolves null on 401 without clearing the local session itself', () => {
      const { service, httpMock } = setup();
      service.ensureHydrated().subscribe();
      httpMock.expectOne('/api/auth/me').flush({ user: COACH_USER });
      const clear = vi.spyOn(service, 'clearLocalSession');

      let result: UserDto | null | undefined;
      service.refresh().subscribe((user) => (result = user));
      httpMock
        .expectOne('/api/auth/me')
        .flush({}, { status: 401, statusText: 'Unauthorized' });

      expect(result).toBeNull();
      expect(clear).not.toHaveBeenCalled();
      httpMock.verify();
    });

    it('keeps the user and the cache on a 500', () => {
      const { service, httpMock } = setup();
      service.ensureHydrated().subscribe();
      httpMock.expectOne('/api/auth/me').flush({ user: COACH_USER });

      let result: UserDto | null | undefined;
      service.refresh().subscribe((user) => (result = user));
      httpMock
        .expectOne('/api/auth/me')
        .flush({}, { status: 500, statusText: 'Server Error' });

      expect(result).toEqual(COACH_USER);
      expect(service.currentUser()).toEqual(COACH_USER);
      let replayed: UserDto | null | undefined;
      service.ensureHydrated().subscribe((user) => (replayed = user));
      expect(replayed).toEqual(COACH_USER);
      httpMock.verify();
    });
  });
});
