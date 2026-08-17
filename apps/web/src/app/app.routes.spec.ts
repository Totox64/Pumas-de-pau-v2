import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import type { UserDto } from '@pumas/shared-contracts';
import { appRoutes } from './app.routes';
import { AuthService } from './core/auth/auth.service';

/**
 * Test d'INTÉGRATION navigation (US-001) : vérifie de bout en bout que les
 * routes protégées par `circleGuard` respectent les 4 critères d'acceptation
 * de US-001 (backlog), par opposition aux tests unitaires du guard
 * (`circle.guard.spec.ts`) qui isolent la logique de décision avec un double
 * d'`AuthService`.
 */

const COACH: UserDto = {
  id: 'u1',
  email: 'coach@pumas.fr',
  role: 'coach-staff',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const ADMIN: UserDto = {
  id: 'u2',
  email: 'admin@pumas.fr',
  role: 'bureau-admin',
  createdAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Hydrate `AuthService` avec la session donnée (ou l'absence de session)
 * **avant** de déclencher la navigation, puis navigue.
 *
 * `ensureHydrated()` est idempotent (observable mis en cache) : en la
 * résolvant explicitement ici, en dehors du pipeline de navigation, le
 * `circleGuard` invoqué pendant `harness.navigateByUrl()` récupère l'état
 * déjà résolu et ne ré-émet **aucune** requête HTTP — ce qui évite toute
 * dépendance à l'ordonnancement interne (micro-tâches) du pipeline de
 * navigation de `RouterTestingHarness` pour satisfaire un `expectOne` au bon
 * moment.
 */
async function navigateWithSession(
  harness: RouterTestingHarness,
  httpMock: HttpTestingController,
  authService: AuthService,
  url: string,
  sessionUser: UserDto | null,
): Promise<void> {
  const hydration = firstValueFrom(authService.ensureHydrated());
  const req = httpMock.expectOne('/auth/me');
  if (sessionUser) {
    req.flush({ user: sessionUser });
  } else {
    req.flush(
      { error: { code: 'UNAUTHENTICATED', message: 'Non connecté.' } },
      { status: 401, statusText: 'Unauthorized' },
    );
  }
  await hydration;
  await harness.navigateByUrl(url);
}

describe('appRoutes — navigation intégrée (critères US-001)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
      teardown: { destroyAfterEach: true },
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('(a) un visiteur non connecté accédant à une route interne est redirigé vers /login', async () => {
    const harness = await RouterTestingHarness.create();

    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/espace-coach',
      null,
    );

    expect(router.url).toBe('/login');
  });

  it("(b) un coach-staff est bloqué sur l'espace bureau-admin", async () => {
    const harness = await RouterTestingHarness.create();

    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/bureau-admin',
      COACH,
    );

    expect(router.url).toBe('/access-denied');
  });

  it('(c) un bureau-admin accède à l’espace bureau-admin', async () => {
    const harness = await RouterTestingHarness.create();

    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/bureau-admin',
      ADMIN,
    );

    expect(router.url).toBe('/bureau-admin');
  });

  it('(d) un coach-staff accède à l’espace coach', async () => {
    const harness = await RouterTestingHarness.create();

    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/espace-coach',
      COACH,
    );

    expect(router.url).toBe('/espace-coach');
  });
});
