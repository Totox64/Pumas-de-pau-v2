import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, signal } from '@angular/core';
import {
  ComponentFixture,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { MatBadge } from '@angular/material/badge';
import { MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, map, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import type { UserDto } from '@pumas/shared-contracts';
import { App } from './app';
import { appConfig } from './app.config';
import { AuthService } from './core/auth/auth.service';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { InstallationService } from './core/pwa/installation.service';
import type { Plateforme } from './core/pwa/plateforme';

/**
 * Double de `BreakpointObserver` : pilote le format compact (< 960 px) sans
 * dépendre de `window.matchMedia` (non fiable sous jsdom). `BehaviorSubject`
 * pour simuler un changement de format en cours de vie (`setCompact`).
 */
class FakeBreakpointObserver {
  private readonly matches$: BehaviorSubject<boolean>;

  constructor(initialCompact: boolean) {
    this.matches$ = new BehaviorSubject(initialCompact);
  }

  observe() {
    return this.matches$.pipe(map((matches) => ({ matches, breakpoints: {} })));
  }

  setCompact(compact: boolean): void {
    this.matches$.next(compact);
  }
}

/** Double minimal d'`AuthService`, pilotable par test (rôles indépendants). */
class FakeAuthService {
  private user: UserDto | null = null;
  readonly logout = vi.fn().mockReturnValue(of(undefined));

  setUser(user: UserDto | null): void {
    this.user = user;
  }

  currentUser(): UserDto | null {
    return this.user;
  }

  roles(): readonly string[] {
    return this.user?.roles ?? [];
  }

  isAuthenticated(): boolean {
    return this.user !== null;
  }
}

/** Double d'`InstallationService` : plateforme et mode standalone pilotables. */
class FakeInstallationService {
  readonly plateforme = signal<Plateforme>('autre');
  readonly estMobile = computed(() => this.plateforme() !== 'autre');
  readonly estInstallee = signal(false);
  readonly promptDisponible = signal(false);
  readonly demanderInstallation = vi.fn().mockResolvedValue('indisponible');
}

const BASE: Omit<UserDto, 'id' | 'email' | 'roles'> = {
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  diplomas: [],
  createdAt: '2026-01-01T00:00:00.000Z',
};
const COACH: UserDto = {
  ...BASE,
  id: 'u1',
  email: 'coach@pumas.fr',
  roles: ['coach'],
};
const ADMIN: UserDto = {
  ...BASE,
  id: 'u2',
  email: 'admin@pumas.fr',
  roles: ['bureau-admin'],
};
const MULTI: UserDto = {
  ...BASE,
  id: 'u3',
  email: 'multi@pumas.fr',
  roles: ['joueur', 'bureau-admin', 'coach'],
};
const DUO: UserDto = {
  ...BASE,
  id: 'u7',
  email: 'duo@pumas.fr',
  roles: ['coach', 'bureau-admin'],
};
const SANS_ROLE: UserDto = {
  ...BASE,
  id: 'u4',
  email: 'nouveau@pumas.fr',
  roles: [],
};
const OFFICIEL: UserDto = {
  ...BASE,
  id: 'u5',
  email: 'officiel@pumas.fr',
  roles: ['officiel'],
};
const OFFICIEL_ADMIN: UserDto = {
  ...BASE,
  id: 'u6',
  email: 'oa@pumas.fr',
  roles: ['officiel-admin'],
};

interface ShellOptions {
  compact?: boolean;
  user?: UserDto | null;
  pageTitle?: string;
  routes?: Parameters<typeof provideRouter>[0];
  plateforme?: Plateforme;
  installee?: boolean;
}

function configureShell({
  compact = false,
  user = null,
  pageTitle = '',
  routes = [],
  plateforme = 'autre',
  installee = false,
}: ShellOptions = {}) {
  const breakpoints = new FakeBreakpointObserver(compact);
  const auth = new FakeAuthService();
  auth.setUser(user);
  const installation = new FakeInstallationService();
  installation.plateforme.set(plateforme);
  installation.estInstallee.set(installee);
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter(routes),
      { provide: BreakpointObserver, useValue: breakpoints },
      { provide: AuthService, useValue: auth as unknown as AuthService },
      {
        provide: InstallationService,
        useValue: installation as unknown as InstallationService,
      },
      {
        provide: PageTitleStrategy,
        useValue: { pageTitle: signal(pageTitle) },
      },
    ],
  });
  return { breakpoints, auth, installation };
}

/**
 * Rend `App` et force le contenu de tout bloc `@defer` présent (menu de
 * compte, `on idle`, DT-022) à son état `Complete` : déterministe en test,
 * sans dépendre du déclenchement réel d'`requestIdleCallback`. Sans bloc
 * `@defer` instancié (visiteur non connecté), `getDeferBlocks()` renvoie un
 * tableau vide et cet appel est un no-op.
 */
async function render(): Promise<ComponentFixture<App>> {
  await TestBed.compileComponents();
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Complete);
  }
  fixture.detectChanges();
  return fixture;
}

/**
 * Variante de `render()` qui force les blocs `@defer` du menu de compte à
 * rester à l'état `@placeholder` (au lieu de `Complete`) : vérifie le rendu
 * affiché le temps du chargement (`on idle`, DT-022).
 */
async function renderWithPlaceholder(): Promise<ComponentFixture<App>> {
  await TestBed.compileComponents();
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Placeholder);
  }
  fixture.detectChanges();
  return fixture;
}

function q<T extends Element = HTMLElement>(
  fixture: ComponentFixture<App>,
  selector: string,
): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
}

function texts(fixture: ComponentFixture<App>, selector: string): string[] {
  return Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll(selector),
  ).map((el) => (el.textContent ?? '').trim());
}

const MENU_BUTTON =
  'button[aria-label="Afficher ou masquer le menu de navigation"]';

@Component({ standalone: true, template: '' })
class Stub {}

describe('App — configuration applicative', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...appConfig.providers,
        {
          provide: BreakpointObserver,
          useValue: new FakeBreakpointObserver(false),
        },
      ],
    });
  });

  it('creates the root component', async () => {
    const fixture = await render();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('branche PageTitleStrategy comme TitleStrategy du routeur (même instance)', () => {
    expect(TestBed.inject(TitleStrategy)).toBe(
      TestBed.inject(PageTitleStrategy),
    );
  });
});

describe('App — format étendu (≥ 960 px) : barre haute, liens en ligne', () => {
  it('affiche le lockup du club, lié à l’accueil (charte §E)', async () => {
    configureShell({ compact: false });
    const fixture = await render();
    const logo = q<HTMLImageElement>(
      fixture,
      'mat-toolbar a[routerLink="/"] img.app-shell__logo',
    );
    expect(logo).toBeTruthy();
    expect(logo?.getAttribute('src')).toBe('/theme/logo/pumas-lockup-dark.svg');
    expect(logo?.getAttribute('alt')).toBe('Pumas de Pau');
  });

  it('rend la navigation en ligne, sans menu latéral ni hamburger', async () => {
    configureShell({ compact: false });
    const fixture = await render();
    expect(
      q(fixture, 'mat-toolbar nav[data-testid="session-nav"]'),
    ).toBeTruthy();
    expect(
      q(fixture, 'nav[data-testid="session-nav"] a[routerLink="/"]'),
    ).toBeTruthy();
    expect(q(fixture, 'mat-sidenav')).toBeFalsy();
    expect(q(fixture, MENU_BUTTON)).toBeFalsy();
    expect(q(fixture, '[data-testid="page-title"]')).toBeFalsy();
  });

  it('enveloppe la barre dans un landmark banner (<header>)', async () => {
    configureShell({ compact: false });
    const fixture = await render();
    expect(q(fixture, 'header mat-toolbar.app-shell__bar')).toBeTruthy();
  });

  it('offre un lien d’évitement (skip link) vers le contenu principal', async () => {
    configureShell({ compact: false });
    const fixture = await render();
    const skip = q<HTMLAnchorElement>(fixture, 'a.app-shell__skip-link');
    expect(skip?.getAttribute('href')).toBe('#main-content');
    expect(q(fixture, 'main#main-content')).toBeTruthy();
  });

  it('expose la page courante aux lecteurs d’écran (aria-current="page") sur le lien actif', async () => {
    configureShell({
      compact: false,
      user: ADMIN,
      routes: [
        { path: '', component: Stub },
        { path: 'comptes', component: Stub },
      ],
    });
    const fixture = await render();
    await TestBed.inject(Router).navigate(['/comptes']);
    fixture.detectChanges();

    const active = q(
      fixture,
      'nav[data-testid="session-nav"] a[data-testid="nav-comptes"]',
    );
    expect(active?.getAttribute('aria-current')).toBe('page');
    const home = q(fixture, 'nav[data-testid="session-nav"] a[routerLink="/"]');
    expect(home?.hasAttribute('aria-current')).toBe(false);
  });
});

describe('App — format compact (< 960 px) : hamburger + menu latéral', () => {
  it('rend le hamburger et un menu latéral fermé, sans navigation en ligne', async () => {
    configureShell({ compact: true });
    const fixture = await render();
    expect(q(fixture, MENU_BUTTON)).toBeTruthy();
    expect(q(fixture, 'mat-sidenav')).toBeTruthy();
    expect(
      q(fixture, 'mat-sidenav mat-nav-list[data-testid="session-nav"]'),
    ).toBeTruthy();
    expect(
      q(fixture, 'mat-toolbar nav[data-testid="session-nav"]'),
    ).toBeFalsy();
    expect(fixture.componentInstance['drawerOpened']()).toBe(false);
    expect(q(fixture, MENU_BUTTON)?.getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('offre aussi le lien d’évitement en compact', async () => {
    configureShell({ compact: true });
    const fixture = await render();
    expect(
      q<HTMLAnchorElement>(fixture, 'a.app-shell__skip-link')?.getAttribute(
        'href',
      ),
    ).toBe('#main-content');
    expect(q(fixture, 'main#main-content')).toBeTruthy();
  });

  it('lie le hamburger au tiroir (aria-controls) et libellise le landmark du menu', async () => {
    configureShell({ compact: true });
    const fixture = await render();
    const drawerId = q(fixture, 'mat-sidenav')?.getAttribute('id');
    expect(drawerId).toBeTruthy();
    expect(q(fixture, MENU_BUTTON)?.getAttribute('aria-controls')).toBe(
      drawerId,
    );
    expect(
      q(
        fixture,
        'mat-sidenav mat-nav-list[data-testid="session-nav"]',
      )?.getAttribute('aria-label'),
    ).toBe('Navigation principale');
  });

  it('ouvre le menu au clic sur le hamburger', async () => {
    configureShell({ compact: true });
    const fixture = await render();
    q<HTMLButtonElement>(fixture, MENU_BUTTON)?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['drawerOpened']()).toBe(true);
    expect(q(fixture, MENU_BUTTON)?.getAttribute('aria-expanded')).toBe('true');
  });

  it('affiche le titre de la page courante dans la barre', async () => {
    configureShell({ compact: true, pageTitle: 'Comptes' });
    const fixture = await render();
    expect(
      q(fixture, 'mat-toolbar [data-testid="page-title"]')?.textContent?.trim(),
    ).toBe('Comptes');
  });

  it('referme le menu après un clic sur un lien', async () => {
    configureShell({ compact: true });
    const fixture = await render();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    q<HTMLButtonElement>(fixture, MENU_BUTTON)?.click();
    fixture.detectChanges();
    q<HTMLAnchorElement>(fixture, 'mat-sidenav a[routerLink="/"]')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['drawerOpened']()).toBe(false);
  });

  it('resynchronise l’état quand Material referme le tiroir (Échap/backdrop)', async () => {
    configureShell({ compact: true });
    const fixture = await render();
    q<HTMLButtonElement>(fixture, MENU_BUTTON)?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['drawerOpened']()).toBe(true);

    fixture.debugElement
      .query(By.css('mat-sidenav'))
      .triggerEventHandler('openedChange', false);
    fixture.detectChanges();
    expect(fixture.componentInstance['drawerOpened']()).toBe(false);
  });

  it('place l’email dans le pied du menu, pas dans la barre', async () => {
    configureShell({ compact: true, user: COACH });
    const fixture = await render();
    expect(q(fixture, 'mat-toolbar [data-testid="account-email"]')).toBeFalsy();
    expect(
      q(
        fixture,
        'mat-sidenav [data-testid="account-email"]',
      )?.textContent?.trim(),
    ).toBe('coach@pumas.fr');
  });

  it('retire le menu et le remet à fermé quand le format passe à étendu', async () => {
    const { breakpoints } = configureShell({ compact: true });
    const fixture = await render();
    q<HTMLButtonElement>(fixture, MENU_BUTTON)?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['drawerOpened']()).toBe(true);

    breakpoints.setCompact(false);
    fixture.detectChanges();
    expect(q(fixture, 'mat-sidenav')).toBeFalsy();
    expect(fixture.componentInstance['drawerOpened']()).toBe(false);

    breakpoints.setCompact(true);
    fixture.detectChanges();
    expect(q(fixture, 'mat-sidenav')).toBeTruthy();
    expect(fixture.componentInstance['drawerOpened']()).toBe(false);
  });
});

describe.each([
  { label: 'étendu', compact: false },
  { label: 'compact', compact: true },
])(
  'App — navigation conditionnelle par rôles indépendants (format $label)',
  ({ compact }) => {
    it('propose Connexion et aucune Déconnexion quand personne n’est connecté', async () => {
      configureShell({ compact });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/login"]')).toBeTruthy();
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'Déconnexion',
      );
    });

    it('propose Déconnexion et aucune Connexion une fois connecté', async () => {
      configureShell({ compact, user: COACH });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/login"]')).toBeFalsy();
      expect(q(fixture, 'button[data-testid="logout"]')).toBeTruthy();
    });

    it('n’affiche ni « Espace coach » ni « Bureau admin » pour un visiteur', async () => {
      configureShell({ compact });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/espace-coach"]')).toBeFalsy();
      expect(q(fixture, 'a[routerLink="/bureau-admin"]')).toBeFalsy();
    });

    it('affiche « Espace coach » mais pas « Bureau admin » pour un coach', async () => {
      configureShell({ compact, user: COACH });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/espace-coach"]')).toBeTruthy();
      expect(q(fixture, 'a[routerLink="/bureau-admin"]')).toBeFalsy();
    });

    it('affiche « Bureau admin » mais pas « Espace coach » pour un bureau-admin sans rôle coach', async () => {
      configureShell({ compact, user: ADMIN });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/espace-coach"]')).toBeFalsy();
      expect(q(fixture, 'a[routerLink="/bureau-admin"]')).toBeTruthy();
    });

    it('n’affiche « Comptes » que pour un bureau-admin ou un officiel-admin, sans « Bureau admin » pour ce dernier', async () => {
      configureShell({ compact, user: COACH });
      let fixture = await render();
      expect(q(fixture, '[data-testid="nav-comptes"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-comptes"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIEL_ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-comptes"]')).toBeTruthy();
      expect(fixture.nativeElement.textContent).not.toContain('Bureau admin');
    });

    it('affiche « Événements » pour un coach, un bureau-admin, un officiel et un officiel-admin, pas pour un visiteur ni un compte sans rôle', async () => {
      configureShell({ compact });
      let fixture = await render();
      expect(q(fixture, '[data-testid="nav-evenements"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: SANS_ROLE });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-evenements"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: COACH });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-evenements"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-evenements"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIEL });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-evenements"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIEL_ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-evenements"]')).toBeTruthy();
    });

    it('la déconnexion appelle AuthService.logout(), referme le menu et ramène à l’accueil', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      const fixture = await render();
      const router = TestBed.inject(Router);
      const navigateSpy = vi
        .spyOn(router, 'navigateByUrl')
        .mockResolvedValue(true);

      q<HTMLButtonElement>(fixture, 'button[data-testid="logout"]')?.click();
      fixture.detectChanges();

      expect(auth.logout).toHaveBeenCalled();
      expect(navigateSpy).toHaveBeenCalledWith('/');
      expect(fixture.componentInstance['drawerOpened']()).toBe(false);
    });

    it('déconnexion en cours : bouton occupé (disabled + aria-busy), un second clic ne relance rien', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      const enCours = new Subject<void>();
      auth.logout.mockReturnValue(enCours);
      const fixture = await render();
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const bouton = () =>
        q<HTMLButtonElement>(fixture, 'button[data-testid="logout"]');

      bouton()?.click();
      fixture.detectChanges();

      expect(bouton()?.disabled).toBe(true);
      expect(bouton()?.getAttribute('aria-busy')).toBe('true');
      // Même si le clic passait (bouton re-rendu), la méthode est gardée.
      fixture.componentInstance['logout']();
      expect(auth.logout).toHaveBeenCalledTimes(1);

      enCours.next();
      enCours.complete();
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(false);
      expect(bouton()?.getAttribute('aria-busy')).toBeNull();
    });

    it('déconnexion en échec : message d’erreur, bouton de nouveau actif, pas de navigation', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      auth.logout.mockReturnValue(throwError(() => new Error('réseau')));
      const fixture = await render();
      const navigateSpy = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);

      q<HTMLButtonElement>(fixture, 'button[data-testid="logout"]')?.click();
      fixture.detectChanges();

      const erreur = q(fixture, '[data-testid="logout-error"]');
      expect(erreur?.getAttribute('role')).toBe('alert');
      expect(erreur?.textContent?.trim()).toBe(
        "La déconnexion n'a pas abouti. Vérifiez votre connexion et réessayez.",
      );
      expect(
        q<HTMLButtonElement>(fixture, 'button[data-testid="logout"]')?.disabled,
      ).toBe(false);
      expect(navigateSpy).not.toHaveBeenCalled();

      // Nouvel essai réussi : le message disparaît.
      auth.logout.mockReturnValue(of(undefined));
      q<HTMLButtonElement>(fixture, 'button[data-testid="logout"]')?.click();
      fixture.detectChanges();
      expect(q(fixture, '[data-testid="logout-error"]')).toBeFalsy();
    });

    it('n’utilise aucune icône Material dans les liens de session', async () => {
      configureShell({ compact, user: ADMIN });
      const fixture = await render();
      expect(q(fixture, '[data-testid="session-nav"] mat-icon')).toBeFalsy();
    });
  },
);

describe('App — zone compte (badges de rôle, email)', () => {
  it('affiche un badge par rôle porté, dans l’ordre Bureau · Coach, jusqu’à deux rôles', async () => {
    configureShell({ compact: false, user: DUO });
    const fixture = await render();
    expect(
      texts(fixture, 'mat-toolbar [data-testid="role-badges"] li'),
    ).toEqual(['Bureau', 'Coach']);
    expect(q(fixture, '[data-testid="role-badges-overflow"]')).toBeFalsy();
  });

  it('au-delà de deux rôles, n’affiche que les deux premiers suivis d’une puce « +N » (reste en tooltip)', async () => {
    configureShell({ compact: false, user: MULTI });
    const fixture = await render();
    expect(
      texts(fixture, 'mat-toolbar [data-testid="role-badges"] li'),
    ).toEqual(['Bureau', 'Coach', '+1']);

    const overflow = q(
      fixture,
      'mat-toolbar [data-testid="role-badges-overflow"]',
    );
    expect(overflow).toBeTruthy();
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="role-badges-overflow"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Joueur');
    expect(overflow?.getAttribute('aria-label')).toBe('Autres rôles : Joueur');
    expect(overflow?.getAttribute('tabindex')).toBe('0');
  });

  it('la puce « +N » compte et liste tous les rôles restants', async () => {
    configureShell({
      compact: false,
      user: {
        ...MULTI,
        roles: [
          'joueur',
          'officiel',
          'bureau-admin',
          'coach',
          'officiel-admin',
        ],
      },
    });
    const fixture = await render();
    expect(
      texts(fixture, 'mat-toolbar [data-testid="role-badges"] li'),
    ).toEqual(['Bureau', 'Admin officiels', '+3']);
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="role-badges-overflow"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Coach · Officiel · Joueur');
  });

  it('n’affiche aucun badge pour un compte sans rôle', async () => {
    configureShell({ compact: false, user: SANS_ROLE });
    const fixture = await render();
    expect(q(fixture, '[data-testid="role-badges"]')).toBeFalsy();
  });

  it('garde le badge nommé dans la barre au format compact quand un seul rôle est porté', async () => {
    configureShell({ compact: true, user: ADMIN });
    const fixture = await render();
    expect(
      texts(fixture, 'mat-toolbar [data-testid="role-badges"] li'),
    ).toEqual(['Bureau']);
    expect(q(fixture, '[data-testid="role-badges-summary"]')).toBeFalsy();
  });

  it('en compact, replie plusieurs rôles en un badge Material chiffré (détail en tooltip)', async () => {
    configureShell({ compact: true, user: MULTI });
    const fixture = await render();

    // Le titre reprend la main : plus de liste de badges dépliée.
    expect(q(fixture, '[data-testid="role-badges"]')).toBeFalsy();

    // Une vignette unique portant le nombre de rôles.
    const summary = q(
      fixture,
      'mat-toolbar [data-testid="role-badges-summary"]',
    );
    expect(summary).toBeTruthy();
    const badge = fixture.debugElement
      .query(By.directive(MatBadge))
      .injector.get(MatBadge);
    expect(String(badge.content)).toBe('3');

    // Détail complet accessible : tooltip Material + aria-label.
    const tooltip = fixture.debugElement
      .query(By.directive(MatTooltip))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Bureau · Coach · Joueur');
    expect(summary?.getAttribute('aria-label')).toContain(
      'Bureau · Coach · Joueur',
    );

    // Focusable au clavier : le tooltip s'ouvre aussi au focus, pas seulement
    // au survol souris / appui long tactile.
    expect(summary?.getAttribute('tabindex')).toBe('0');
  });

  it('affiche l’email dans la barre au format étendu', async () => {
    configureShell({ compact: false, user: ADMIN });
    const fixture = await render();
    expect(
      q(
        fixture,
        'mat-toolbar [data-testid="account-email"]',
      )?.textContent?.trim(),
    ).toBe('admin@pumas.fr');
  });

  it('n’affiche ni email ni badge pour un visiteur, mais le bouton Connexion dans la barre', async () => {
    configureShell({ compact: false });
    const fixture = await render();
    expect(q(fixture, '[data-testid="account-email"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="role-badges"]')).toBeFalsy();
    expect(q(fixture, 'mat-toolbar a[routerLink="/login"]')).toBeTruthy();
  });
});

const INSTALL_LINK = 'mat-toolbar a[data-testid="install-link"]';

describe('App — bouton « Installer » (PWA, DT-037)', () => {
  it('apparaît en compact sur iOS quand l’app n’est pas installée, avant les badges', async () => {
    configureShell({ compact: true, plateforme: 'ios', user: MULTI });
    const fixture = await render();
    const link = q<HTMLAnchorElement>(fixture, INSTALL_LINK);
    expect(link).toBeTruthy();
    expect(link?.getAttribute('href')).toBe('/installation');
    expect(link?.textContent).toContain('Installer');
    expect(link?.getAttribute('aria-label')).toBe(
      "Installer l'application sur ce téléphone",
    );
    expect(link?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'install_mobile',
    );
    const badges = q(fixture, '[data-testid="role-badges-summary"]');
    expect(badges).toBeTruthy();
    // Le lien précède la vignette dans le DOM (ordre : titre · Installer · badges).
    const position = link && badges ? link.compareDocumentPosition(badges) : 0;
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('apparaît en compact sur Android', async () => {
    configureShell({ compact: true, plateforme: 'android' });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeTruthy();
  });

  it('est absent au format étendu, même sur mobile', async () => {
    configureShell({ compact: false, plateforme: 'ios' });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();
  });

  it('est absent quand l’OS n’est pas reconnu (desktop étroit)', async () => {
    configureShell({ compact: true, plateforme: 'autre' });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();
  });

  it('est absent quand l’app tourne déjà installée (standalone)', async () => {
    configureShell({ compact: true, plateforme: 'android', installee: true });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();
  });

  it('apparaît par réaction quand la fenêtre passe en compact', async () => {
    const { breakpoints } = configureShell({
      compact: false,
      plateforme: 'android',
    });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();

    breakpoints.setCompact(true);
    fixture.detectChanges();

    expect(q(fixture, INSTALL_LINK)).toBeTruthy();
  });

  it('avec le bouton, un rôle unique se replie en vignette chiffrée (titre préservé)', async () => {
    configureShell({ compact: true, plateforme: 'android', user: COACH });
    const fixture = await render();
    expect(q(fixture, '[data-testid="role-badges"]')).toBeFalsy();
    const summary = q(fixture, '[data-testid="role-badges-summary"]');
    expect(summary).toBeTruthy();
    expect(summary?.getAttribute('aria-label')).toBe('Rôles : Coach');
  });

  it('sans le bouton (OS autre), un rôle unique garde son badge nommé', async () => {
    configureShell({ compact: true, plateforme: 'autre', user: COACH });
    const fixture = await render();
    expect(q(fixture, '[data-testid="role-badges"]')).toBeTruthy();
    expect(q(fixture, '[data-testid="role-badges-summary"]')).toBeFalsy();
  });
});

describe('App — menu de compte sur l’email (accès Notifications)', () => {
  it('en format étendu connecté, le bouton compte affiche l’email et un chevron, et ouvre le menu vers Notifications', async () => {
    configureShell({ compact: false, user: COACH });
    const fixture = await render();

    const trigger = q<HTMLButtonElement>(
      fixture,
      'mat-toolbar [data-testid="account-menu-trigger"]',
    );
    expect(trigger).toBeTruthy();
    expect(
      trigger
        ?.querySelector('[data-testid="account-email"]')
        ?.textContent?.trim(),
    ).toBe('coach@pumas.fr');
    expect(trigger?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'expand_more',
    );

    trigger?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const item = document.querySelector<HTMLAnchorElement>(
      '[data-testid="account-menu-notifications"]',
    );
    expect(item).toBeTruthy();
    expect(item?.getAttribute('routerLink')).toBe('/notifications');
  });

  it('en compact, le pied du drawer porte son propre déclencheur ; le clic sur Notifications referme le drawer', async () => {
    configureShell({
      compact: true,
      user: COACH,
      routes: [{ path: 'notifications', component: Stub }],
    });
    const fixture = await render();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    q<HTMLButtonElement>(fixture, MENU_BUTTON)?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['drawerOpened']()).toBe(true);

    const trigger = q<HTMLButtonElement>(
      fixture,
      'mat-sidenav [data-testid="account-menu-trigger-drawer"]',
    );
    expect(trigger).toBeTruthy();

    trigger?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const item = document.querySelector<HTMLAnchorElement>(
      '[data-testid="account-menu-notifications"]',
    );
    expect(item).toBeTruthy();

    item?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['drawerOpened']()).toBe(false);
  });

  it('sans utilisateur connecté, aucun déclencheur de menu de compte (lien Connexion inchangé)', async () => {
    configureShell({ compact: false });
    const fixtureEtendu = await render();
    expect(
      q(fixtureEtendu, '[data-testid="account-menu-trigger"]'),
    ).toBeFalsy();
    expect(q(fixtureEtendu, 'a[routerLink="/login"]')).toBeTruthy();

    TestBed.resetTestingModule();
    configureShell({ compact: true });
    const fixtureCompact = await render();
    expect(
      q(fixtureCompact, '[data-testid="account-menu-trigger-drawer"]'),
    ).toBeFalsy();
    expect(q(fixtureCompact, 'a[routerLink="/login"]')).toBeTruthy();
  });

  it('le chevron passe de expand_more à expand_less à l’ouverture du menu, et revient à la fermeture', async () => {
    configureShell({ compact: false, user: COACH });
    const fixture = await render();
    const icon = () =>
      q(
        fixture,
        '[data-testid="account-menu-trigger"] mat-icon',
      )?.textContent?.trim();
    expect(icon()).toBe('expand_more');

    const trigger = fixture.debugElement
      .query(By.directive(MatMenuTrigger))
      .injector.get(MatMenuTrigger);
    trigger.openMenu();
    fixture.detectChanges();
    expect(icon()).toBe('expand_less');

    trigger.closeMenu();
    fixture.detectChanges();
    expect(icon()).toBe('expand_more');
  });

  it('à l’état @placeholder (avant hydratation), affiche l’email en texte simple, sans déclencheur', async () => {
    configureShell({ compact: false, user: COACH });
    const fixture = await renderWithPlaceholder();

    const placeholder = q(fixture, 'mat-toolbar [data-testid="account-email"]');
    expect(placeholder?.tagName).toBe('SPAN');
    expect(placeholder?.textContent?.trim()).toBe('coach@pumas.fr');
    expect(placeholder?.querySelector('mat-icon')).toBeFalsy();
    expect(q(fixture, '[data-testid="account-menu-trigger"]')).toBeFalsy();
  });
});
