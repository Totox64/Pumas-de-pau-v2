import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
import type { EventTeamDto, UserDto } from '@pumas/shared-contracts';
import { App } from './app';
import { appConfig } from './app.config';
import { AuthService } from './core/auth/auth.service';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { InstallationService } from './core/pwa/installation.service';
import type { Plateforme } from './core/pwa/plateforme';
import { CoachedTeamsService } from './core/teams/coached-teams.service';
import { StatsEntryService } from './core/stats/stats-entry.service';
import { canSeeStats } from './core/auth/access';

/**
 * Fake `BreakpointObserver`: drives the compact layout (< 960 px) without
 * depending on `window.matchMedia` (unreliable under jsdom). `BehaviorSubject`
 * to simulate a layout change during the lifetime (`setCompact`).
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

/** Minimal fake `AuthService`, drivable per test (independent roles). */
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

/** Fake `InstallationService`: drivable platform and standalone mode. */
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
  parentOfPlayer: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const COACH: UserDto = {
  ...BASE,
  firstName: 'Camille',
  lastName: 'Martin',
  id: 'u1',
  email: 'coach@pumas.fr',
  roles: ['coach'],
};
const ADMIN: UserDto = {
  ...BASE,
  firstName: 'Dominique',
  lastName: 'Durand',
  id: 'u2',
  email: 'admin@pumas.fr',
  roles: ['bureau-admin'],
};
const MULTI: UserDto = {
  ...BASE,
  id: 'u3',
  email: 'multi@pumas.fr',
  roles: ['officiel', 'bureau-admin', 'coach'],
};
const DUO: UserDto = {
  ...BASE,
  id: 'u7',
  email: 'duo@pumas.fr',
  roles: ['coach', 'bureau-admin'],
};
const COACH_PLAYER: UserDto = {
  ...BASE,
  id: 'u8',
  email: 'coach-player@pumas.fr',
  roles: ['coach', 'joueur'],
};
const NO_ROLE: UserDto = {
  ...BASE,
  id: 'u4',
  email: 'nouveau@pumas.fr',
  roles: [],
};
const OFFICIAL: UserDto = {
  ...BASE,
  id: 'u5',
  email: 'officiel@pumas.fr',
  roles: ['officiel'],
};
const OFFICIAL_ADMIN: UserDto = {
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
  platform?: Plateforme;
  installed?: boolean;
  /** The coach's only coached team (`singleTeam` of `CoachedTeamsService`). */
  singleTeam?: EventTeamDto | null;
  /** The account has a stats destination (`StatsEntryService`). */
  hasStats?: boolean;
}

function configureShell({
  compact = false,
  user = null,
  pageTitle = '',
  routes = [],
  platform = 'autre',
  installed = false,
  singleTeam = null,
  hasStats = true,
}: ShellOptions = {}) {
  const breakpoints = new FakeBreakpointObserver(compact);
  const auth = new FakeAuthService();
  auth.setUser(user);
  const installation = new FakeInstallationService();
  installation.plateforme.set(platform);
  installation.estInstallee.set(installed);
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
      {
        provide: CoachedTeamsService,
        useValue: { singleTeam: signal(singleTeam) },
      },
      {
        provide: StatsEntryService,
        useValue: {
          available: computed(
            () => hasStats && canSeeStats(auth.currentUser()),
          ),
        },
      },
    ],
  });
  return { breakpoints, auth, installation };
}

/**
 * Renders `App` and forces the content of any present `@defer` block (account
 * menu, `on idle`, DT-022) to its `Complete` state: deterministic in tests,
 * without depending on the real `requestIdleCallback` trigger. With no
 * `@defer` block instantiated (logged-out visitor), `getDeferBlocks()`
 * returns an empty array and this call is a no-op.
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
 * Variant of `render()` that keeps the account menu `@defer` blocks in the
 * `@placeholder` state (instead of `Complete`): checks the rendering shown
 * while loading (`on idle`, DT-022).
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

/**
 * Variant of `render()` where the deferred account menu chunk fails to load
 * (`@error` state of the `@defer` blocks).
 */
async function renderWithDeferError(): Promise<ComponentFixture<App>> {
  await TestBed.compileComponents();
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Error);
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

/**
 * Opens the account menu (bar or drawer footer trigger) and returns its
 * "Déconnexion" entry, rendered in the CDK overlay.
 */
async function openLogoutEntry(
  fixture: ComponentFixture<App>,
): Promise<HTMLButtonElement | null> {
  q<HTMLButtonElement>(
    fixture,
    '[data-testid^="account-menu-trigger"]',
  )?.click();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return document.querySelector<HTMLButtonElement>(
    '[data-testid="account-menu-logout"]',
  );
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
  it('affiche le lockup du club, lié à / (charte §E)', async () => {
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

  it('place les liens dans la zone défilante à chevrons, entre le lockup et la zone compte', async () => {
    configureShell({ compact: false, user: MULTI });
    const fixture = await render();
    const nav = q(fixture, 'mat-toolbar nav[data-testid="session-nav"]');
    const scrolledLinks = nav?.querySelectorAll('app-nav-scroller a') ?? [];
    expect(scrolledLinks.length).toBeGreaterThan(1);
    expect(scrolledLinks.length).toBe(nav?.querySelectorAll('a').length);
  });

  it('rend la navigation en ligne, sans menu latéral ni hamburger', async () => {
    configureShell({ compact: false, user: COACH });
    const fixture = await render();
    expect(
      q(fixture, 'mat-toolbar nav[data-testid="session-nav"]'),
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
      'nav[data-testid="session-nav"] a[data-testid="nav-accounts"]',
    );
    expect(active?.getAttribute('aria-current')).toBe('page');
    const events = q(
      fixture,
      'nav[data-testid="session-nav"] a[data-testid="nav-events"]',
    );
    expect(events?.hasAttribute('aria-current')).toBe(false);
  });

  it('marque « Bureau admin » aria-current="page" sur le hub lui-même, sans attribut hors de sa section', async () => {
    configureShell({
      compact: false,
      user: ADMIN,
      routes: [
        { path: '', component: Stub },
        { path: 'bureau-admin', component: Stub },
        { path: 'comptes', component: Stub },
      ],
    });
    const fixture = await render();
    const bureau = () =>
      q(
        fixture,
        'nav[data-testid="session-nav"] a[routerLink="/bureau-admin"]',
      );

    await TestBed.inject(Router).navigateByUrl('/bureau-admin?x=1');
    fixture.detectChanges();
    expect(bureau()?.getAttribute('aria-current')).toBe('page');

    await TestBed.inject(Router).navigateByUrl('/comptes');
    fixture.detectChanges();
    expect(bureau()?.hasAttribute('aria-current')).toBe(false);
  });

  it('garde « Bureau admin » actif sur les pages du référentiel', async () => {
    configureShell({
      compact: false,
      user: ADMIN,
      routes: [
        { path: '', component: Stub },
        { path: 'bureau-admin', component: Stub },
        { path: 'referentiel/equipes', component: Stub },
      ],
    });
    const fixture = await render();
    await TestBed.inject(Router).navigate(['/referentiel/equipes']);
    fixture.detectChanges();

    const bureau = q(
      fixture,
      'nav[data-testid="session-nav"] a[routerLink="/bureau-admin"]',
    );
    expect(bureau?.classList).toContain('app-shell__nav-link--active');
    // A page of the section, not the hub itself.
    expect(bureau?.getAttribute('aria-current')).toBe('true');
  });
});

describe.each([
  { label: 'étendu', compact: false },
  { label: 'compact', compact: true },
])(
  'App — entrée « Mes équipes » / « Mon équipe » sur l’effectif (format $label)',
  ({ compact }) => {
    const ONLY_TEAM: EventTeamDto = {
      id: 't1',
      categoryId: 'cat-1',
      name: 'Élite 15U',
      officialDefaults: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      editable: true,
      coached: true,
    };
    const routes = [
      { path: '', component: Stub },
      { path: 'mes-equipes', component: Stub },
      { path: 'evenements', component: Stub },
      { path: 'referentiel/equipes', component: Stub },
      { path: 'referentiel/equipes/:id/effectif', component: Stub },
    ];

    async function renderAt(
      url: string,
      user: UserDto = DUO,
      singleTeam: EventTeamDto | null = null,
    ) {
      configureShell({ compact, user, routes, singleTeam });
      const fixture = await render();
      await TestBed.inject(Router).navigateByUrl(url);
      fixture.detectChanges();
      const link = (selector: string) =>
        q(fixture, `[data-testid="session-nav"] ${selector}`);
      return {
        bureau: link('a[routerLink="/bureau-admin"]'),
        myTeams: link('a[data-testid="nav-my-teams"]'),
        events: link('a[data-testid="nav-events"]'),
      };
    }

    const ACTIVE = 'app-shell__nav-link--active';

    it('sur l’effectif ouvert depuis « Mes équipes », seul « Mes équipes » est actif', async () => {
      const { bureau, myTeams } = await renderAt(
        '/referentiel/equipes/t1/effectif?depuis=mes-equipes',
      );
      expect(bureau?.classList).not.toContain(ACTIVE);
      expect(bureau?.hasAttribute('aria-current')).toBe(false);
      expect(myTeams?.classList).toContain(ACTIVE);
      // A page reached from "Mes équipes", not the list itself.
      expect(myTeams?.getAttribute('aria-current')).toBe('true');
    });

    it('sur l’effectif ouvert par Bureau admin (sans « depuis »), seul « Bureau admin » est actif', async () => {
      const { bureau, myTeams } = await renderAt(
        '/referentiel/equipes/t1/effectif',
      );
      expect(bureau?.classList).toContain(ACTIVE);
      expect(bureau?.getAttribute('aria-current')).toBe('true');
      expect(myTeams?.classList).not.toContain(ACTIVE);
      expect(myTeams?.hasAttribute('aria-current')).toBe(false);
    });

    it('marque « Mes équipes » aria-current="page" sur la liste elle-même', async () => {
      const { myTeams } = await renderAt('/mes-equipes');
      expect(myTeams?.classList).toContain(ACTIVE);
      expect(myTeams?.getAttribute('aria-current')).toBe('page');
    });

    it('sur l’effectif de son unique équipe, seul « Mon équipe » est actif', async () => {
      const { bureau, myTeams } = await renderAt(
        '/referentiel/equipes/t1/effectif?depuis=mes-equipes',
        DUO,
        ONLY_TEAM,
      );
      expect(bureau?.classList).not.toContain(ACTIVE);
      expect(bureau?.hasAttribute('aria-current')).toBe(false);
      expect(myTeams?.classList).toContain(ACTIVE);
      expect(myTeams?.getAttribute('aria-current')).toBe('page');
    });

    it('« Mon équipe » n’est pas aria-current="page" sur l’effectif d’une autre équipe', async () => {
      const { myTeams } = await renderAt(
        '/referentiel/equipes/t2/effectif?depuis=mes-equipes',
        DUO,
        ONLY_TEAM,
      );
      expect(myTeams?.classList).toContain(ACTIVE);
      expect(myTeams?.getAttribute('aria-current')).toBe('true');
    });

    it('« depuis=mes-equipes » sur la liste des équipes laisse « Bureau admin » actif', async () => {
      const { bureau, myTeams } = await renderAt(
        '/referentiel/equipes?depuis=mes-equipes',
      );
      expect(bureau?.classList).toContain(ACTIVE);
      expect(myTeams?.classList).not.toContain(ACTIVE);
    });

    it('« depuis=mes-equipes » sur les événements n’active pas « Mes équipes »', async () => {
      const { events, myTeams } = await renderAt(
        '/evenements?depuis=mes-equipes',
        COACH,
      );
      expect(events?.classList).toContain(ACTIVE);
      expect(myTeams?.classList).not.toContain(ACTIVE);
      expect(myTeams?.hasAttribute('aria-current')).toBe(false);
    });
  },
);

describe('App — format compact (< 960 px) : hamburger + menu latéral', () => {
  it('rend le hamburger et un menu latéral fermé, sans navigation en ligne', async () => {
    configureShell({ compact: true, user: COACH });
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
    configureShell({ compact: true, user: COACH });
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

  it('place « Prénom Nom » dans le pied du menu, pas dans la barre', async () => {
    configureShell({ compact: true, user: COACH });
    const fixture = await render();
    expect(q(fixture, 'mat-toolbar [data-testid="account-name"]')).toBeFalsy();
    expect(
      q(
        fixture,
        'mat-sidenav [data-testid="account-name"]',
      )?.textContent?.trim(),
    ).toBe('Camille Martin');
  });

  it('les liens du menu latéral ne passent pas par la zone défilante', async () => {
    configureShell({ compact: true, user: MULTI });
    const fixture = await render();
    expect(q(fixture, 'app-nav-scroller')).toBeFalsy();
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

    it('propose Déconnexion en dernier dans le menu Mon compte, et aucune Connexion, une fois connecté', async () => {
      configureShell({ compact, user: COACH });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/login"]')).toBeFalsy();
      const entry = await openLogoutEntry(fixture);
      expect(entry).toBeTruthy();
      const entries = document.querySelectorAll('[mat-menu-item]');
      expect(entries[entries.length - 1]).toBe(entry);
    });

    it('aucun bouton Déconnexion hors du menu Mon compte (barre et pied du menu latéral)', async () => {
      configureShell({ compact, user: COACH });
      const fixture = await render();
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'Déconnexion',
      );
    });

    it('n’affiche pas « Bureau admin » pour un visiteur', async () => {
      configureShell({ compact });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/bureau-admin"]')).toBeFalsy();
    });

    it('n’affiche pas « Bureau admin » pour un coach', async () => {
      configureShell({ compact, user: COACH });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/bureau-admin"]')).toBeFalsy();
    });

    it('affiche « Bureau admin » pour un bureau-admin', async () => {
      configureShell({ compact, user: ADMIN });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/bureau-admin"]')).toBeTruthy();
    });

    it('ne propose aucun lien « Espace coach », même à un coach', async () => {
      configureShell({ compact, user: COACH });
      const fixture = await render();
      expect(q(fixture, 'a[routerLink="/espace-coach"]')).toBeFalsy();
    });

    it('n’affiche « Comptes » que pour un bureau-admin, ni « Comptes » ni « Bureau admin » pour un officiel-admin seul', async () => {
      configureShell({ compact, user: COACH });
      let fixture = await render();
      expect(q(fixture, '[data-testid="nav-accounts"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-accounts"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIAL_ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-accounts"]')).toBeFalsy();
      expect(fixture.nativeElement.textContent).not.toContain('Bureau admin');
    });

    it('n’affiche « Officiels » que pour un officiel-admin, juste après « Événements »', async () => {
      configureShell({ compact, user: ADMIN });
      let fixture = await render();
      expect(q(fixture, '[data-testid="nav-officials"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIAL });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-officials"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIAL_ADMIN });
      fixture = await render();
      const link = q(fixture, 'a[data-testid="nav-officials"]');
      expect(link?.getAttribute('href')).toBe('/officiels');
      expect(link?.textContent?.trim()).toBe('Officiels');
      expect(q(fixture, '[data-testid="nav-events"]')?.nextElementSibling).toBe(
        q(fixture, 'a[data-testid="nav-officials"]'),
      );
    });

    it('un coach voit « Mes équipes » entre « Événements » et « Notes de frais »', async () => {
      configureShell({ compact, user: COACH });
      const fixture = await render();
      const link = q(fixture, 'a[data-testid="nav-my-teams"]');
      expect(link?.getAttribute('href')).toBe('/mes-equipes');
      expect(link?.textContent?.trim()).toBe('Mes équipes');
      expect(link?.previousElementSibling).toBe(
        q(fixture, '[data-testid="nav-events"]'),
      );
      expect(link?.nextElementSibling).toBe(
        q(fixture, '[data-testid="nav-expense-reports"]'),
      );
    });

    it('un coach d’une seule équipe voit « Mon équipe », qui mène droit à son effectif', async () => {
      configureShell({
        compact,
        user: COACH,
        singleTeam: {
          id: 't1',
          categoryId: 'cat-1',
          name: 'Élite 15U',
          officialDefaults: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          editable: true,
          coached: true,
        },
      });
      const fixture = await render();
      const link = q(fixture, 'a[data-testid="nav-my-teams"]');
      expect(link?.textContent?.trim()).toBe('Mon équipe');
      expect(link?.getAttribute('href')).toBe(
        '/referentiel/equipes/t1/effectif?depuis=mes-equipes',
      );
    });

    it('un compte sans rôle coach ne voit pas « Mes équipes »', async () => {
      for (const user of [ADMIN, OFFICIAL_ADMIN, NO_ROLE, null]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        expect(q(fixture, '[data-testid="nav-my-teams"]')).toBeFalsy();
      }
    });

    it('un coach voit « Notes de frais » entre « Événements » et « Officiels »', async () => {
      configureShell({
        compact,
        user: { ...COACH, roles: ['coach', 'officiel-admin'] },
      });
      const fixture = await render();
      const link = q(fixture, 'a[data-testid="nav-expense-reports"]');
      expect(link?.getAttribute('href')).toBe('/notes-de-frais');
      expect(link?.textContent?.trim()).toBe('Notes de frais');
      expect(link?.previousElementSibling).toBe(
        q(fixture, '[data-testid="nav-my-teams"]'),
      );
      expect(link?.nextElementSibling).toBe(
        q(fixture, '[data-testid="nav-officials"]'),
      );
    });

    it('un bureau-admin sans rôle coach ne la voit pas', async () => {
      for (const user of [ADMIN, OFFICIAL_ADMIN, NO_ROLE, null]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        expect(q(fixture, '[data-testid="nav-expense-reports"]')).toBeFalsy();
      }
    });

    it('affiche « Événements » pour tout compte portant un rôle, pas pour un visiteur ni un compte sans rôle', async () => {
      configureShell({ compact });
      let fixture = await render();
      expect(q(fixture, '[data-testid="nav-events"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: NO_ROLE });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-events"]')).toBeFalsy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: COACH });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-events"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-events"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIAL });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-events"]')).toBeTruthy();

      TestBed.resetTestingModule();
      configureShell({ compact, user: OFFICIAL_ADMIN });
      fixture = await render();
      expect(q(fixture, '[data-testid="nav-events"]')).toBeTruthy();
    });

    it('le menu montre Présences avant Stats au coach, au joueur et au parent d’un enfant joueur, deux fois', async () => {
      const allowed: UserDto[] = [
        COACH,
        { ...BASE, id: 'u8', email: 'joueur@pumas.fr', roles: ['joueur'] },
        { ...NO_ROLE, parentOfPlayer: true },
      ];
      for (const user of allowed) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        const link = q(fixture, 'a[data-testid="nav-attendance"]');
        expect(link?.getAttribute('href')).toBe('/presences');
        expect(link?.textContent?.trim()).toBe('Présences');
        expect(link?.previousElementSibling).toBe(
          q(
            fixture,
            user.roles.includes('coach')
              ? '[data-testid="nav-expense-reports"]'
              : '[data-testid="nav-events"]',
          ),
        );
        expect(link?.nextElementSibling).toBe(
          q(fixture, '[data-testid="nav-stats"]'),
        );
      }
      for (const user of [OFFICIAL, ADMIN, null]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        expect(q(fixture, '[data-testid="nav-attendance"]')).toBeFalsy();
      }
    });

    it('le menu montre Stats après Présences au coach, au joueur et au parent d’un enfant joueur, deux fois', async () => {
      const allowed: UserDto[] = [
        COACH,
        { ...BASE, id: 'u8', email: 'joueur@pumas.fr', roles: ['joueur'] },
        { ...NO_ROLE, parentOfPlayer: true },
      ];
      for (const user of allowed) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        const link = q(fixture, 'a[data-testid="nav-stats"]');
        expect(link?.getAttribute('href')).toBe('/stats');
        expect(link?.textContent?.trim()).toBe('Stats');
        expect(link?.previousElementSibling).toBe(
          q(fixture, '[data-testid="nav-attendance"]'),
        );
      }
      for (const user of [OFFICIAL, ADMIN, null]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        expect(q(fixture, '[data-testid="nav-stats"]')).toBeFalsy();
      }
    });

    it('cache Stats au coach, au joueur et au parent sans page de stats (aucun championnat suivi)', async () => {
      for (const user of [
        COACH,
        { ...BASE, id: 'u8', email: 'joueur@pumas.fr', roles: ['joueur'] },
        { ...NO_ROLE, parentOfPlayer: true },
      ] satisfies UserDto[]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user, hasStats: false });
        const fixture = await render();
        expect(q(fixture, '[data-testid="nav-stats"]')).toBeFalsy();
      }
    });

    it('un parent sans rôle d’un enfant joueur voit Événements', async () => {
      configureShell({
        compact,
        user: { ...NO_ROLE, parentOfPlayer: true },
      });
      const fixture = await render();
      expect(q(fixture, '[data-testid="nav-events"]')).toBeTruthy();
    });

    it('affiche « Boutique » en tête du menu pour tout compte portant un rôle, pas pour un visiteur, un compte sans rôle ni un parent sans rôle', async () => {
      for (const user of [
        null,
        NO_ROLE,
        { ...NO_ROLE, parentOfPlayer: true },
      ]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        expect(q(fixture, '[data-testid="nav-shop"]')).toBeFalsy();
      }
      for (const user of [COACH, ADMIN, OFFICIAL, OFFICIAL_ADMIN]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        const link = q(fixture, 'a[data-testid="nav-shop"]');
        expect(link?.getAttribute('href')).toBe('/boutique');
        expect(link?.textContent?.trim()).toBe('Boutique');
        expect(link?.previousElementSibling).toBeNull();
      }
    });

    it('range les entrées du menu par ordre alphabétique, accents ignorés', async () => {
      configureShell({
        compact,
        user: { ...ADMIN, roles: ['coach', 'bureau-admin', 'officiel-admin'] },
      });
      const fixture = await render();
      const labels = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll(
          '[data-testid="session-nav"] a',
        ),
        (link) => link.textContent?.trim() ?? '',
      );
      expect(labels).toEqual([
        'Boutique',
        'Bureau admin',
        'Comptes',
        'Évènements',
        'Mes équipes',
        'Notes de frais',
        'Officiels',
        'Présences',
        'Stats',
      ]);
      expect(labels).toEqual(
        [...labels].sort((a, b) => a.localeCompare(b, 'fr')),
      );
    });

    it('n’affiche aucun bloc de navigation vide pour un visiteur ni un compte sans rôle', async () => {
      for (const user of [null, NO_ROLE]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        expect(q(fixture, '[data-testid="session-nav"]')).toBeFalsy();
      }
    });

    it('n’affiche aucune entrée « Accueil », quelle que soit la session', async () => {
      for (const user of [null, NO_ROLE, ADMIN, COACH, OFFICIAL]) {
        TestBed.resetTestingModule();
        configureShell({ compact, user });
        const fixture = await render();
        expect(q(fixture, '[data-testid="nav-home"]')).toBeFalsy();
        expect(
          q(fixture, '[data-testid="session-nav"] a[routerLink="/"]'),
        ).toBeFalsy();
      }
    });

    it('la déconnexion appelle AuthService.logout(), referme le menu et ramène à /', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      const fixture = await render();
      const router = TestBed.inject(Router);
      const navigateSpy = vi
        .spyOn(router, 'navigateByUrl')
        .mockResolvedValue(true);

      (await openLogoutEntry(fixture))?.click();
      fixture.detectChanges();

      expect(auth.logout).toHaveBeenCalled();
      expect(navigateSpy).toHaveBeenCalledWith('/');
      expect(fixture.componentInstance['drawerOpened']()).toBe(false);
    });

    it('déconnexion en cours : entrée occupée (disabled + aria-busy), un second clic ne relance rien', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      const inProgress = new Subject<void>();
      auth.logout.mockReturnValue(inProgress);
      const fixture = await render();
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

      (await openLogoutEntry(fixture))?.click();
      fixture.detectChanges();

      const entry = await openLogoutEntry(fixture);
      expect(entry?.disabled).toBe(true);
      expect(entry?.getAttribute('aria-busy')).toBe('true');
      // Even if the click went through, the method is guarded.
      fixture.componentInstance['logout']();
      expect(auth.logout).toHaveBeenCalledTimes(1);

      inProgress.next();
      inProgress.complete();
      fixture.detectChanges();
      expect(entry?.disabled).toBe(false);
      expect(entry?.getAttribute('aria-busy')).toBeNull();
    });

    it('déconnexion en échec : message d’erreur, bouton de nouveau actif, pas de navigation', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      auth.logout.mockReturnValue(throwError(() => new Error('réseau')));
      const fixture = await render();
      const navigateSpy = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);

      (await openLogoutEntry(fixture))?.click();
      fixture.detectChanges();

      // In the account area (bar) or the drawer footer, not in the menu.
      const error = q(fixture, '[data-testid="logout-error"]');
      expect(error?.getAttribute('role')).toBe('alert');
      expect(error?.textContent?.trim()).toBe(
        "La déconnexion n'a pas abouti. Vérifiez votre connexion et réessayez.",
      );
      expect(navigateSpy).not.toHaveBeenCalled();
      const entry = await openLogoutEntry(fixture);
      expect(entry?.disabled).toBe(false);

      // Successful retry: the message disappears.
      auth.logout.mockReturnValue(of(undefined));
      entry?.click();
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

  it('le badge du rôle joueur porte son modificateur, pas celui des autres rôles', async () => {
    configureShell({ compact: false, user: COACH_PLAYER });
    const fixture = await render();
    const items = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'mat-toolbar [data-testid="role-badges"] li',
      ),
    );
    expect(
      items.map((li) => li.classList.contains('app-shell__badge--joueur')),
    ).toEqual([false, true]);
  });

  it('affiche le badge « Parent » avec son modificateur', async () => {
    configureShell({
      compact: false,
      user: { ...COACH_PLAYER, roles: ['parent'] },
    });
    const fixture = await render();
    const item = q(fixture, 'mat-toolbar [data-testid="role-badges"] li');
    expect(item?.textContent?.trim()).toBe('Parent');
    expect(item?.classList).toContain('app-shell__badge--parent');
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
    expect(tooltip.message).toBe('Officiel');
    expect(overflow?.getAttribute('aria-label')).toBe(
      'Autres rôles : Officiel',
    );
    expect(overflow?.getAttribute('tabindex')).toBe('0');
  });

  it('avant le chargement différé du tooltip (@placeholder), la puce « +N » et la vignette sont déjà affichées et libellées (DT-022)', async () => {
    configureShell({ compact: false, user: MULTI });
    const wide = await renderWithPlaceholder();
    const overflow = q(wide, '[data-testid="role-badges-overflow"]');
    expect(overflow?.textContent?.trim()).toBe('+1');
    expect(overflow?.getAttribute('aria-label')).toBe(
      'Autres rôles : Officiel',
    );
    expect(wide.debugElement.query(By.directive(MatTooltip))).toBeNull();

    TestBed.resetTestingModule();
    configureShell({ compact: true, user: MULTI });
    const compact = await renderWithPlaceholder();
    const summary = q(compact, '[data-testid="role-badges-summary"]');
    expect(summary?.getAttribute('aria-label')).toContain(
      'Bureau · Coach · Officiel',
    );
    expect(
      String(
        compact.debugElement
          .query(By.directive(MatBadge))
          .injector.get(MatBadge).content,
      ),
    ).toBe('3');
    expect(compact.debugElement.query(By.directive(MatTooltip))).toBeNull();
  });

  it('la puce « +N » compte et liste tous les rôles restants', async () => {
    configureShell({
      compact: false,
      user: {
        ...MULTI,
        roles: ['officiel', 'bureau-admin', 'coach', 'officiel-admin'],
      },
    });
    const fixture = await render();
    expect(
      texts(fixture, 'mat-toolbar [data-testid="role-badges"] li'),
    ).toEqual(['Bureau', 'Admin officiels', '+2']);
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="role-badges-overflow"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Coach · Officiel');
  });

  it('n’affiche aucun badge pour un compte sans rôle', async () => {
    configureShell({ compact: false, user: NO_ROLE });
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

    // The title takes over: no expanded badge list anymore.
    expect(q(fixture, '[data-testid="role-badges"]')).toBeFalsy();

    // A single thumbnail carrying the number of roles.
    const summary = q(
      fixture,
      'mat-toolbar [data-testid="role-badges-summary"]',
    );
    expect(summary).toBeTruthy();
    const badge = fixture.debugElement
      .query(By.directive(MatBadge))
      .injector.get(MatBadge);
    expect(String(badge.content)).toBe('3');

    // Full detail accessible: Material tooltip + aria-label.
    const tooltip = fixture.debugElement
      .query(By.directive(MatTooltip))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Bureau · Coach · Officiel');
    expect(summary?.getAttribute('aria-label')).toContain(
      'Bureau · Coach · Officiel',
    );

    // Keyboard focusable: the tooltip also opens on focus, not only on mouse
    // hover / touch long press.
    expect(summary?.getAttribute('tabindex')).toBe('0');
  });

  it('affiche « Prénom Nom » dans la barre au format étendu, pas l’email', async () => {
    configureShell({ compact: false, user: ADMIN });
    const fixture = await render();
    expect(
      q(
        fixture,
        'mat-toolbar [data-testid="account-name"]',
      )?.textContent?.trim(),
    ).toBe('Dominique Durand');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
      'admin@pumas.fr',
    );
  });

  it('n’affiche ni nom ni badge pour un visiteur, mais le bouton Connexion dans la barre', async () => {
    configureShell({ compact: false });
    const fixture = await render();
    expect(q(fixture, '[data-testid="account-name"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="role-badges"]')).toBeFalsy();
    expect(q(fixture, 'mat-toolbar a[routerLink="/login"]')).toBeTruthy();
  });
});

const INSTALL_LINK = 'mat-toolbar a[data-testid="install-link"]';

describe('App — bouton « Installer » (PWA, DT-037)', () => {
  it('apparaît en compact sur iOS quand l’app n’est pas installée, avant les badges', async () => {
    configureShell({ compact: true, platform: 'ios', user: MULTI });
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
    // The link precedes the thumbnail in the DOM (order: title · Installer · badges).
    const position = link && badges ? link.compareDocumentPosition(badges) : 0;
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('apparaît en compact sur Android', async () => {
    configureShell({ compact: true, platform: 'android' });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeTruthy();
  });

  it('est absent au format étendu, même sur mobile', async () => {
    configureShell({ compact: false, platform: 'ios' });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();
  });

  it('est absent quand l’OS n’est pas reconnu (desktop étroit)', async () => {
    configureShell({ compact: true, platform: 'autre' });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();
  });

  it('est absent quand l’app tourne déjà installée (standalone)', async () => {
    configureShell({ compact: true, platform: 'android', installed: true });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();
  });

  it('apparaît par réaction quand la fenêtre passe en compact', async () => {
    const { breakpoints } = configureShell({
      compact: false,
      platform: 'android',
    });
    const fixture = await render();
    expect(q(fixture, INSTALL_LINK)).toBeFalsy();

    breakpoints.setCompact(true);
    fixture.detectChanges();

    expect(q(fixture, INSTALL_LINK)).toBeTruthy();
  });

  it('avec le bouton, un rôle unique se replie en vignette chiffrée (titre préservé)', async () => {
    configureShell({ compact: true, platform: 'android', user: COACH });
    const fixture = await render();
    expect(q(fixture, '[data-testid="role-badges"]')).toBeFalsy();
    const summary = q(fixture, '[data-testid="role-badges-summary"]');
    expect(summary).toBeTruthy();
    expect(summary?.getAttribute('aria-label')).toBe('Rôles : Coach');
  });

  it('sans le bouton (OS autre), un rôle unique garde son badge nommé', async () => {
    configureShell({ compact: true, platform: 'autre', user: COACH });
    const fixture = await render();
    expect(q(fixture, '[data-testid="role-badges"]')).toBeTruthy();
    expect(q(fixture, '[data-testid="role-badges-summary"]')).toBeFalsy();
  });
});

describe('App — menu de compte sur le nom (accès Notifications)', () => {
  it('en format étendu connecté, le bouton compte affiche « Prénom Nom » et un chevron, et ouvre le menu vers Notifications', async () => {
    configureShell({ compact: false, user: COACH });
    const fixture = await render();

    const trigger = q<HTMLButtonElement>(
      fixture,
      'mat-toolbar [data-testid="account-menu-trigger"]',
    );
    expect(trigger).toBeTruthy();
    expect(
      trigger
        ?.querySelector('[data-testid="account-name"]')
        ?.textContent?.trim(),
    ).toBe('Camille Martin');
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
    const fixtureExtended = await render();
    expect(
      q(fixtureExtended, '[data-testid="account-menu-trigger"]'),
    ).toBeFalsy();
    expect(q(fixtureExtended, 'a[routerLink="/login"]')).toBeTruthy();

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

  it('à l’état @placeholder (avant hydratation), affiche « Prénom Nom » en texte simple, sans déclencheur', async () => {
    configureShell({ compact: false, user: COACH });
    const fixture = await renderWithPlaceholder();

    const placeholder = q(fixture, 'mat-toolbar [data-testid="account-name"]');
    expect(placeholder?.tagName).toBe('SPAN');
    expect(placeholder?.textContent?.trim()).toBe('Camille Martin');
    expect(placeholder?.getAttribute('title')).toBe('Camille Martin');
    expect(placeholder?.querySelector('mat-icon')).toBeFalsy();
    expect(q(fixture, '[data-testid="account-menu-trigger"]')).toBeFalsy();
  });
});

describe.each([
  { label: 'étendu', compact: false },
  { label: 'compact', compact: true },
])(
  'App — menu de compte introuvable (@error du chargement différé, format $label)',
  ({ compact }) => {
    it('affiche le nom et un bouton Déconnexion simple qui déconnecte', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      const fixture = await renderWithDeferError();
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

      expect(
        q(fixture, '[data-testid="account-name"]')?.textContent?.trim(),
      ).toBe('Camille Martin');
      const button = q<HTMLButtonElement>(
        fixture,
        'button[data-testid="logout-fallback"]',
      );
      expect(button?.textContent?.trim()).toBe('Déconnexion');

      button?.click();
      fixture.detectChanges();
      expect(auth.logout).toHaveBeenCalledTimes(1);
    });

    it('le bouton de repli est occupé pendant la déconnexion', async () => {
      const { auth } = configureShell({ compact, user: COACH });
      auth.logout.mockReturnValue(new Subject<void>());
      const fixture = await renderWithDeferError();
      const button = () =>
        q<HTMLButtonElement>(fixture, 'button[data-testid="logout-fallback"]');

      button()?.click();
      fixture.detectChanges();

      expect(button()?.disabled).toBe(true);
      expect(button()?.getAttribute('aria-busy')).toBe('true');
    });
  },
);

// jsdom computes no layout: the narrow bar spacing is checked on the source.
describe('App shell: barre compacte sous 360 px', () => {
  it('resserre les marges et les espaces pour laisser « Officiels » entier à côté du badge', () => {
    const styles = readFileSync(join(__dirname, 'app.scss'), 'utf-8');
    const narrow =
      /^ {6}@media \(max-width: 359\.98px\) \{([^}]*)\}/m.exec(styles)?.[1] ??
      '';
    expect(narrow).toContain('gap: var(--space-2);');
    expect(narrow).toContain('padding: 0 var(--space-3);');
  });
});
