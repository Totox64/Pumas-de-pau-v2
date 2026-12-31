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
import {
  DEFAULT_VALIDITY_YEARS,
  ROLES,
  type UserDto,
} from '@pumas/shared-contracts';
import { appRoutes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { authGuard } from './core/auth/auth.guard';

/**
 * Navigation INTEGRATION test (independent roles): verifies end to end that
 * the routes protected by `roleGuard` meet the acceptance criteria (revised
 * US-001 backlog), as opposed to the guard's unit tests (`role.guard.spec.ts`)
 * which isolate the decision logic with an `AuthService` double.
 */

const COACH: UserDto = {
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

const ADMIN: UserDto = {
  id: 'u2',
  email: 'admin@pumas.fr',
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  roles: ['bureau-admin'],
  diplomas: [],
  parentOfPlayer: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Hydrates `AuthService` with the given session (or the absence of a session)
 * **before** triggering the navigation, then navigates.
 *
 * `ensureHydrated()` is idempotent (cached observable): by resolving it
 * explicitly here, outside the navigation pipeline, the `roleGuard` invoked
 * during `harness.navigateByUrl()` picks up the already-resolved state and
 * emits **no** HTTP request — which avoids any dependency on the internal
 * scheduling (microtasks) of the `RouterTestingHarness` navigation pipeline
 * to satisfy an `expectOne` at the right moment.
 */
async function navigateWithSession(
  harness: RouterTestingHarness,
  httpMock: HttpTestingController,
  authService: AuthService,
  url: string,
  sessionUser: UserDto | null,
): Promise<void> {
  const hydration = firstValueFrom(authService.ensureHydrated());
  const req = httpMock.expectOne('/api/auth/me');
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
      '/bureau-admin',
      null,
    );

    expect(router.url).toBe('/login?retour=%2Fbureau-admin');
  });

  it("(b) un coach est bloqué sur l'espace bureau-admin", async () => {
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

  it('(d) /espace-coach n’existe pas : un coach tombe sur la page introuvable', async () => {
    const harness = await RouterTestingHarness.create();

    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/espace-coach',
      COACH,
    );

    expect(router.url).toBe('/espace-coach');
    expect(harness.routeNativeElement?.textContent).toContain(
      'Page introuvable',
    );
  });

  it('(e) /evenements est ouvert à un coach, un bureau-admin, un officiel et un officiel-admin, chacun seul, fermé à un compte sans rôle', async () => {
    let harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/evenements',
      COACH,
    );
    expect(router.url).toBe('/evenements');
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/evenements',
      ADMIN,
    );
    expect(router.url).toBe('/evenements');
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/evenements', {
      ...COACH,
      id: 'u10',
      roles: ['officiel'],
    });
    expect(router.url).toBe('/evenements');
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/evenements', {
      ...COACH,
      id: 'u11',
      roles: ['officiel-admin'],
    });
    expect(router.url).toBe('/evenements');
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/evenements', {
      ...COACH,
      id: 'u13',
      roles: [],
    });
    expect(router.url).toBe('/access-denied');
  });

  it('/presences refuse un officiel seul et accepte un joueur', async () => {
    let harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/presences', {
      ...COACH,
      id: 'u20',
      roles: ['officiel'],
    });
    expect(router.url).toBe('/access-denied');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/presences', {
      ...COACH,
      id: 'u21',
      roles: ['joueur'],
    });
    expect(router.url).toBe('/presences');
    httpMock
      .expectOne((r) => r.url === '/api/presences/taux')
      .flush({ teams: [] });
    expect(harness.routeNativeElement?.textContent).toContain('Présences');
  });

  describe('/stats', () => {
    it('déclare le titre Stats et garde ses pages de joueur et d’équipe', () => {
      for (const path of [
        'stats',
        'stats/joueur/:userId',
        'stats/equipe/:teamId',
      ]) {
        const route = appRoutes.find((r) => r.path === path);
        expect(route?.title).toBe('Stats');
        expect(route?.canActivate?.length).toBeGreaterThan(0);
      }
    });

    it.each(['/stats/joueur/u1', '/stats/equipe/t1'])(
      '%s refuse un bureau-admin seul',
      async (url) => {
        const harness = await RouterTestingHarness.create();
        await navigateWithSession(harness, httpMock, authService, url, {
          ...COACH,
          id: 'u30',
          roles: ['bureau-admin'],
        });
        expect(router.url).toBe('/access-denied');
      },
    );

    it('/stats envoie un joueur vers sa page', async () => {
      const harness = await RouterTestingHarness.create();
      const hydration = firstValueFrom(authService.ensureHydrated());
      httpMock
        .expectOne('/api/auth/me')
        .flush({ user: { ...COACH, id: 'u31', roles: ['joueur'] } });
      await hydration;
      const navigation = harness.navigateByUrl('/stats');
      await vi.waitFor(() =>
        httpMock.expectOne('/api/stats/destinations').flush({
          destinations: [{ kind: 'self', id: 'u31', label: 'Moi' }],
        }),
      );
      await navigation;
      expect(router.url).toBe('/stats/joueur/u31');
      // The player page now loads on arrival; its requests are out of scope.
      httpMock.match((req) => req.url.startsWith('/api/stats'));
    });
  });

  describe('compte portant le seul rôle « Parent »', () => {
    const PARENT: UserDto = { ...COACH, id: 'u-parent', roles: ['parent'] };

    it('atterrit sur /evenements', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(harness, httpMock, authService, '/', PARENT);
      expect(router.url).toBe('/evenements');
      httpMock.expectOne('/api/events/teams').flush({ teams: [] });
    });

    it.each([
      '/comptes',
      '/referentiel',
      '/officiels',
      '/mes-equipes',
      '/notes-de-frais',
      '/bureau-admin',
      '/presences',
      '/stats',
    ])('se voit refuser %s sans enfant joueur', async (url) => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(harness, httpMock, authService, url, PARENT);
      expect(router.url).toBe('/access-denied');
    });

    it('ouvre /presences avec un enfant joueur', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(harness, httpMock, authService, '/presences', {
        ...PARENT,
        parentOfPlayer: true,
      });
      expect(router.url).toBe('/presences');
      httpMock
        .expectOne((r) => r.url === '/api/presences/taux')
        .flush({ teams: [] });
    });

    it('ouvre /stats avec un enfant joueur', async () => {
      const harness = await RouterTestingHarness.create();
      const hydration = firstValueFrom(authService.ensureHydrated());
      httpMock
        .expectOne('/api/auth/me')
        .flush({ user: { ...PARENT, parentOfPlayer: true } });
      await hydration;
      const navigation = harness.navigateByUrl('/stats');
      await vi.waitFor(() =>
        httpMock.expectOne('/api/stats/destinations').flush({
          destinations: [{ kind: 'self', id: 'k1', label: 'Hugo' }],
        }),
      );
      await navigation;
      expect(router.url).toBe('/stats/joueur/k1');
      httpMock.match((req) => req.url.startsWith('/api/stats'));
    });
  });

  describe('/boutique (DF-018)', () => {
    it('déclare son titre d’onglet', () => {
      expect(appRoutes.find((r) => r.path === 'boutique')?.title).toBe(
        'Boutique',
      );
    });

    it.each(ROLES)('est ouverte à un compte %s seul', async (role) => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(harness, httpMock, authService, '/boutique', {
        ...COACH,
        id: `u-${role}`,
        roles: [role],
      });
      expect(router.url).toBe('/boutique');
      httpMock.expectOne('/api/shop').flush({ status: 'closed' });
    });

    it('est fermée à un compte sans rôle', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(harness, httpMock, authService, '/boutique', {
        ...COACH,
        id: 'u-none',
        roles: [],
      });
      expect(router.url).toBe('/access-denied');
      httpMock.expectNone('/api/shop');
    });

    it('renvoie un visiteur vers la connexion, avec retour sur la boutique', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/boutique',
        null,
      );
      expect(router.url).toBe('/login?retour=%2Fboutique');
      httpMock.expectNone('/api/shop');
    });
  });

  it('(f) /officiels est ouvert à un officiel-admin, fermé à un bureau-admin seul', async () => {
    let harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/officiels', {
      ...COACH,
      id: 'u12',
      roles: ['officiel-admin'],
    });
    expect(router.url).toBe('/officiels');
    httpMock.expectOne('/api/officiels').flush({
      referenceYear: 2025,
      validityYears: DEFAULT_VALIDITY_YEARS,
      people: [],
    });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/officiels',
      ADMIN,
    );
    expect(router.url).toBe('/access-denied');
  });

  it('(f0) /mes-equipes est ouvert à un coach, fermé à un bureau-admin seul, titre « Mes équipes »', async () => {
    expect(appRoutes.find((r) => r.path === 'mes-equipes')?.title).toBe(
      'Mes équipes',
    );
    let harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/mes-equipes', {
      ...ADMIN,
      roles: ['coach'],
    });
    expect(router.url).toBe('/mes-equipes');
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/mes-equipes',
      ADMIN,
    );
    expect(router.url).toBe('/access-denied');
  });

  it('(f1) /notes-de-frais est ouvert à un coach, fermé à un bureau-admin seul, titre « Notes de frais »', async () => {
    expect(appRoutes.find((r) => r.path === 'notes-de-frais')?.title).toBe(
      'Notes de frais',
    );
    let harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/notes-de-frais',
      { ...ADMIN, roles: ['coach'] },
    );
    expect(router.url).toBe('/notes-de-frais');
    httpMock.expectOne('/api/expense-reports?scope=coach').flush({
      reports: [],
      teams: [],
      ticketStorageFull: false,
      storage: null,
    });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/notes-de-frais',
      ADMIN,
    );
    expect(router.url).toBe('/access-denied');
  });

  it('(f1b) /bureau-admin/notes-de-frais est ouvert à un bureau-admin, fermé à un coach seul, titre « Notes de frais »', async () => {
    expect(
      appRoutes.find((r) => r.path === 'bureau-admin/notes-de-frais')?.title,
    ).toBe('Notes de frais');
    let harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/bureau-admin/notes-de-frais',
      ADMIN,
    );
    expect(router.url).toBe('/bureau-admin/notes-de-frais');
    httpMock.expectOne('/api/expense-reports?scope=bureau').flush({
      reports: [],
      teams: [],
      ticketStorageFull: false,
      storage: null,
    });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/bureau-admin/notes-de-frais',
      { ...ADMIN, roles: ['coach'] },
    );
    expect(router.url).toBe('/access-denied');
  });

  it.each([
    ['bureau-admin', ADMIN, '/bureau-admin/kanban'],
    ['coach seul', { ...ADMIN, roles: ['coach'] }, '/access-denied'],
  ] as const)(
    '(f1c) /bureau-admin/kanban, titre « Kanban » : %s',
    async (_, user, url) => {
      expect(
        appRoutes.find((r) => r.path === 'bureau-admin/kanban')?.title,
      ).toBe('Kanban');
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/bureau-admin/kanban',
        { ...user, roles: [...user.roles] },
      );
      expect(router.url).toBe(url);
      httpMock.match('/api/kanban').forEach((request) =>
        request.flush({
          tickets: [],
          members: [],
          storage: { usedBytes: 0, limitBytes: 0 },
        }),
      );
    },
  );

  it('(f1d) le lien d’un ticket est conservé par la connexion', async () => {
    const harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/bureau-admin/kanban?ticket=abc',
      null,
    );
    expect(router.url).toBe(
      '/login?retour=%2Fbureau-admin%2Fkanban%3Fticket%3Dabc',
    );
  });

  it('(f2) /comptes est ouvert à un bureau-admin, fermé à un officiel-admin seul', async () => {
    let harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/comptes',
      ADMIN,
    );
    expect(router.url).toBe('/comptes');
    httpMock.expectOne('/api/users').flush({ accounts: [] });
    httpMock.expectOne('/api/teams').flush({ teams: [] });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/comptes', {
      ...COACH,
      id: 'u13',
      roles: ['officiel-admin'],
    });
    expect(router.url).toBe('/access-denied');
  });

  describe('route /bureau-admin/inscription (garde bureau-admin)', () => {
    it('déclare son titre d’onglet', () => {
      const route = appRoutes.find(
        (r) => r.path === 'bureau-admin/inscription',
      );
      expect(route?.title).toBe("Documents d'inscription");
    });

    it('est ouverte à un bureau-admin', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/bureau-admin/inscription',
        ADMIN,
      );
      expect(router.url).toBe('/bureau-admin/inscription');
      httpMock
        .expectOne('/api/registration/documents')
        .flush({ documents: [] });
    });

    it('est fermée à un coach', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/bureau-admin/inscription',
        COACH,
      );
      expect(router.url).toBe('/access-denied');
    });

    it('redirige un visiteur non connecté vers /login', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/bureau-admin/inscription',
        null,
      );
      expect(router.url).toBe('/login?retour=%2Fbureau-admin%2Finscription');
    });
  });

  describe('route /bureau-admin/partenaires (garde bureau-admin)', () => {
    it('déclare son titre d’onglet', () => {
      const route = appRoutes.find(
        (r) => r.path === 'bureau-admin/partenaires',
      );
      expect(route?.title).toBe('Partenaires');
    });

    it('est ouverte à un bureau-admin', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/bureau-admin/partenaires',
        ADMIN,
      );
      expect(router.url).toBe('/bureau-admin/partenaires');
      httpMock.expectOne('/api/partners').flush({ partners: [] });
      httpMock.expectOne('/api/partnership/documents').flush({ documents: [] });
    });

    it('est fermée à un coach', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/bureau-admin/partenaires',
        COACH,
      );
      expect(router.url).toBe('/access-denied');
    });

    it('redirige un visiteur non connecté vers /login', async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/bureau-admin/partenaires',
        null,
      );
      expect(router.url).toBe('/login?retour=%2Fbureau-admin%2Fpartenaires');
    });
  });

  describe('routes /referentiel/* (US002-FRONT — garde bureau-admin)', () => {
    it('(e) un coach est bloqué sur le hub /referentiel', async () => {
      const harness = await RouterTestingHarness.create();

      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/referentiel',
        COACH,
      );

      expect(router.url).toBe('/access-denied');
    });

    it('(f) un bureau-admin accède au hub /referentiel', async () => {
      const harness = await RouterTestingHarness.create();

      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/referentiel',
        ADMIN,
      );

      expect(router.url).toBe('/referentiel');
    });

    it('(g) un bureau-admin accède à /referentiel/categories', async () => {
      const harness = await RouterTestingHarness.create();

      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/referentiel/categories',
        ADMIN,
      );

      expect(router.url).toBe('/referentiel/categories');
      httpMock.expectOne('/api/categories').flush({ categories: [] });
    });

    it('(h) un coach accède à /referentiel/equipes/:id/effectif (aligné sur l’exigence back)', async () => {
      const harness = await RouterTestingHarness.create();

      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/referentiel/equipes/team-1/effectif',
        COACH,
      );

      expect(router.url).toBe('/referentiel/equipes/team-1/effectif');
      httpMock.expectOne('/api/teams/team-1/effectif').flush({
        team: {
          id: 'team-1',
          categoryId: 'cat-1',
          name: 'Équipe 1',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        players: [],
      });
      httpMock.expectOne('/api/events/teams').flush({ teams: [] });
      httpMock
        .expectOne('/api/stats/equipes/team-1/championnats')
        .flush({ championships: [] });
    });

    it('(h2) un bureau-admin sans rôle coach n’atteint pas /referentiel/equipes/:id/effectif (rôles indépendants)', async () => {
      const harness = await RouterTestingHarness.create();

      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/referentiel/equipes/team-1/effectif',
        ADMIN,
      );

      expect(router.url).toBe('/access-denied');
    });

    it('(i) /referentiel/joueurs affiche la page « introuvable » sans changer l’adresse', async () => {
      const harness = await RouterTestingHarness.create();

      await navigateWithSession(
        harness,
        httpMock,
        authService,
        '/referentiel/joueurs',
        ADMIN,
      );

      expect(router.url).toBe('/referentiel/joueurs');
      expect(harness.routeNativeElement?.textContent).toContain(
        'Page introuvable',
      );
    });
  });
});

describe('appRoutes — titre de page (barre compacte + onglet navigateur)', () => {
  it('chaque route affichant une page déclare un `title` non vide', () => {
    for (const route of appRoutes.filter((r) => !r.redirectTo)) {
      expect(typeof route.title, `route "${route.path}"`).toBe('string');
      expect(
        (route.title as string).length,
        `route "${route.path}"`,
      ).toBeGreaterThan(0);
    }
  });
});

describe('appRoutes — page d’installation PWA (publique)', () => {
  it('déclare /installation sans garde, avec son titre', () => {
    const route = appRoutes.find((r) => r.path === 'installation');
    expect(route).toBeDefined();
    expect(route?.canActivate).toBeUndefined();
    expect(route?.title).toBe("Installer l'application");
    expect(route?.loadComponent).toBeTypeOf('function');
  });

  it('un visiteur non connecté y accède sans redirection', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
      teardown: { destroyAfterEach: true },
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const authService = TestBed.inject(AuthService);
    const router = TestBed.inject(Router);
    const harness = await RouterTestingHarness.create();

    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/installation',
      null,
    );

    expect(router.url).toBe('/installation');
    httpMock.verify();
  });
});

describe('appRoutes — pages de connexion et d’inscription (visiteurs seulement)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let router: Router;

  beforeEach(() => {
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

  for (const path of ['/login', '/register', '/mot-de-passe-oublie']) {
    it(`un compte connecté qui ouvre ${path} est renvoyé vers /, donc les événements s’il a un rôle`, async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(harness, httpMock, authService, path, COACH);
      expect(router.url).toBe('/evenements');
      httpMock.expectOne('/api/events/teams').flush({ teams: [] });
    });

    it(`un visiteur non connecté accède à ${path}`, async () => {
      const harness = await RouterTestingHarness.create();
      await navigateWithSession(harness, httpMock, authService, path, null);
      expect(router.url).toBe(path);
    });
  }
});

describe('appRoutes — racine / (aucune page, atterrissage selon la session)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let router: Router;

  beforeEach(() => {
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

  it('un compte portant un rôle qui ouvre / atterrit sur /evenements', async () => {
    const harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/', {
      ...COACH,
      roles: ['officiel'],
    });
    expect(router.url).toBe('/evenements');
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });
  });

  it('un compte sans rôle qui ouvre / atterrit sur /en-attente (bandeau d’attente des accès)', async () => {
    const harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/', {
      ...COACH,
      roles: [],
    });
    expect(router.url).toBe('/en-attente');
    expect(harness.routeNativeElement?.textContent).toContain(
      'Votre compte attend ses accès',
    );
  });

  it('un visiteur non connecté qui ouvre / atterrit sur /login', async () => {
    const harness = await RouterTestingHarness.create();
    await navigateWithSession(harness, httpMock, authService, '/', null);
    expect(router.url).toBe('/login');
  });

  it('déclare /en-attente avec son titre d’onglet', () => {
    const route = appRoutes.find((r) => r.path === 'en-attente');
    expect(route?.title).toBe('Accès en attente');
  });

  it('un compte portant un rôle qui ouvre /en-attente est renvoyé vers /evenements', async () => {
    const harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/en-attente',
      COACH,
    );
    expect(router.url).toBe('/evenements');
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });
  });

  it('un visiteur non connecté qui ouvre /en-attente est redirigé vers /login', async () => {
    const harness = await RouterTestingHarness.create();
    await navigateWithSession(
      harness,
      httpMock,
      authService,
      '/en-attente',
      null,
    );
    expect(router.url).toBe('/login?retour=%2Fen-attente');
  });
});

describe('appRoutes — adresse inconnue', () => {
  it('affiche la page « introuvable » sans changer l’adresse', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
      teardown: { destroyAfterEach: true },
    });
    const router = TestBed.inject(Router);
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/page-inexistante');

    expect(router.url).toBe('/page-inexistante');
    expect(harness.routeNativeElement?.textContent).toContain(
      'Page introuvable',
    );
  });

  it('la route générique est déclarée en dernier', () => {
    expect(appRoutes[appRoutes.length - 1]?.path).toBe('**');
  });
});

describe('appRoutes — page de profil (connectés)', () => {
  it('déclare /profil derrière authGuard, avec son titre', () => {
    const route = appRoutes.find((r) => r.path === 'profil');
    expect(route?.title).toBe('Mon profil');
    expect(route?.canActivate).toEqual([authGuard]);
  });

  it('un visiteur non connecté est redirigé vers /login', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(appRoutes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();

    await navigateWithSession(
      harness,
      httpMock,
      TestBed.inject(AuthService),
      '/profil',
      null,
    );

    expect(TestBed.inject(Router).url).toBe('/login?retour=%2Fprofil');
    httpMock.verify();
  });
});
