import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { UserDto } from '@pumas/shared-contracts';
import { AuthService } from './auth.service';

const COACH_USER: UserDto = {
  id: 'u1',
  email: 'coach@pumas.fr',
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  roles: ['coach'],
  diplomas: [],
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
    // Chaque test doit consommer ses propres requêtes en attente.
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
      // Pas d'auto-connexion : l'état de session reste inchangé.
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

  describe('logout()', () => {
    it('POST /auth/logout et efface la session locale', () => {
      const { service, httpMock } = setup();
      service['userSignal'].set(COACH_USER);

      let completed = false;
      service.logout().subscribe({ complete: () => (completed = true) });

      const req = httpMock.expectOne('/api/auth/logout');
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBe(true);
      req.flush(null, { status: 204, statusText: 'No Content' });

      expect(completed).toBe(true);
      expect(service.currentUser()).toBeNull();
      expect(service.roles()).toEqual([]);

      httpMock.verify();
    });

    it('garde la session locale si l’appel échoue (la session serveur peut survivre)', () => {
      const { service, httpMock } = setup();
      service['userSignal'].set(COACH_USER);

      service.logout().subscribe({ error: () => undefined });
      httpMock
        .expectOne('/api/auth/logout')
        .flush(null, { status: 500, statusText: 'Server Error' });

      expect(service.currentUser()).toEqual(COACH_USER);
      httpMock.verify();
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
});
