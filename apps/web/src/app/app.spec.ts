import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, map, of } from 'rxjs';
import { vi } from 'vitest';
import type { UserDto } from '@pumas/shared-contracts';
import { App } from './app';
import { appConfig } from './app.config';
import { AuthService } from './core/auth/auth.service';

/**
 * Double de test pour `BreakpointObserver` : permet de piloter explicitement
 * si le viewport est considere "handset" (mobile) sans dependre de
 * `window.matchMedia` (non fiable sous jsdom). Adossé à un `BehaviorSubject`
 * (plutôt qu'un `of()` figé) pour pouvoir **simuler un changement de
 * breakpoint en cours de vie du composant** (`setMatches`), nécessaire au
 * test de réconciliation du `linkedSignal` (BUG003-T01).
 */
class FakeBreakpointObserver {
  private readonly matches$: BehaviorSubject<boolean>;

  constructor(initialMatches: boolean) {
    this.matches$ = new BehaviorSubject(initialMatches);
  }

  observe() {
    return this.matches$.pipe(map((matches) => ({ matches, breakpoints: {} })));
  }

  setMatches(matches: boolean): void {
    this.matches$.next(matches);
  }
}

/** @returns le double `FakeBreakpointObserver`, pilotable via `setMatches()`. */
function configureTestBed(isHandset: boolean): FakeBreakpointObserver {
  const fakeBreakpointObserver = new FakeBreakpointObserver(isHandset);
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      ...appConfig.providers,
      {
        provide: BreakpointObserver,
        useValue: fakeBreakpointObserver,
      },
    ],
  });
  return fakeBreakpointObserver;
}

describe('App', () => {
  beforeEach(async () => {
    configureTestBed(false);
    await TestBed.compileComponents();
  });

  it('creates the root component', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('affiche le lockup du club dans la toolbar (charte §E)', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const logo = compiled.querySelector(
      'mat-toolbar img.app-shell__logo',
    ) as HTMLImageElement | null;
    expect(logo).toBeTruthy();
    expect(logo?.getAttribute('src')).toBe(
      '/theme/logo/pumas-lockup-dark.svg',
    );
    expect(logo?.getAttribute('alt')).toBe('Pumas de Pau');
  });

  it('propose un lien de navigation Accueil dans le sidenav', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(
      compiled.querySelector('mat-sidenav a[routerLink="/"]'),
    ).toBeTruthy();
  });
});

describe('App — sidenav responsive (mobile-first, DT-009/010)', () => {
  it('est ferme (mode "over") par defaut sur un viewport handset', async () => {
    configureTestBed(true);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['sidenavMode']()).toBe('over');
    expect(fixture.componentInstance['sidenavOpened']()).toBe(false);
  });

  it('s’ouvre quand on clique sur le bouton menu, sur un viewport handset', async () => {
    configureTestBed(true);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const menuButton = (fixture.nativeElement as HTMLElement).querySelector(
      'button[aria-label="Afficher ou masquer le menu de navigation"]',
    ) as HTMLButtonElement;
    menuButton.click();
    fixture.detectChanges();

    expect(fixture.componentInstance['sidenavOpened']()).toBe(true);
  });

  it('est en mode "side", ouvert par défaut, mais repliable au clic sur le bouton menu (BUG003-T01)', async () => {
    configureTestBed(false);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['sidenavMode']()).toBe('side');
    expect(fixture.componentInstance['sidenavOpened']()).toBe(true);

    const menuButton = (fixture.nativeElement as HTMLElement).querySelector(
      'button[aria-label="Afficher ou masquer le menu de navigation"]',
    ) as HTMLButtonElement;

    menuButton.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['sidenavOpened']()).toBe(false);

    menuButton.click();
    fixture.detectChanges();
    expect(fixture.componentInstance['sidenavOpened']()).toBe(true);
  });

  it('réconcilie vers le nouveau défaut après un override manuel quand le breakpoint change (BUG003-T01)', async () => {
    // Ce test prouve que `linkedSignal` **discarde** un override manuel
    // périmé au changement de breakpoint, plutôt que de le laisser
    // "coller" (ce qu'un simple `signal` figé ferait). Une bascule
    // aller-retour du breakpoint inverse le défaut deux fois ; si la
    // réconciliation n'avait pas lieu, la valeur resterait bloquée sur le
    // dernier override manuel au lieu de suivre le nouveau défaut desktop.
    const fakeBreakpointObserver = configureTestBed(false);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const component = fixture.componentInstance;

    // Desktop : ouvert par défaut.
    expect(component['sidenavOpened']()).toBe(true);

    // Override manuel : replié, en désaccord avec le défaut desktop (true).
    const menuButton = (fixture.nativeElement as HTMLElement).querySelector(
      'button[aria-label="Afficher ou masquer le menu de navigation"]',
    ) as HTMLButtonElement;
    menuButton.click();
    fixture.detectChanges();
    expect(component['sidenavOpened']()).toBe(false);

    // Bascule vers "handset" : le défaut handset (fermé) coïncide avec
    // l'override précédent — étape intermédiaire, pas encore probante seule.
    fakeBreakpointObserver.setMatches(true);
    fixture.detectChanges();
    expect(component['sidenavMode']()).toBe('over');
    expect(component['sidenavOpened']()).toBe(false);

    // Retour à "desktop" : si la réconciliation a bien eu lieu à l'étape
    // précédente (discard de l'override), le défaut recalculé ici est de
    // nouveau `true` — **différent** du dernier override manuel (`false`),
    // ce qui prouve que ce n'est pas une valeur figée qui aurait "collé".
    fakeBreakpointObserver.setMatches(false);
    fixture.detectChanges();
    expect(component['sidenavMode']()).toBe('side');
    expect(component['sidenavOpened']()).toBe(true);
  });
});

const COACH: UserDto = {
  id: 'u1',
  email: 'coach@pumas.fr',
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  roles: ['coach'],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const ADMIN: UserDto = {
  id: 'u2',
  email: 'admin@pumas.fr',
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  roles: ['bureau-admin'],
  createdAt: '2026-01-01T00:00:00.000Z',
};

/** Double minimal d'`AuthService`, pilotable par test (shell, rôles indépendants). */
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

function configureShellAuthTestBed(fakeAuth: FakeAuthService): void {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([]),
      { provide: BreakpointObserver, useValue: new FakeBreakpointObserver(false) },
      { provide: AuthService, useValue: fakeAuth as unknown as AuthService },
    ],
  });
}

describe('App — navigation conditionnelle par rôles indépendants', () => {
  it('propose un lien de connexion et aucun lien de déconnexion quand personne n’est connecté', async () => {
    const fakeAuth = new FakeAuthService();
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('a[routerLink="/login"]')).toBeTruthy();
    expect(compiled.textContent).not.toContain('Déconnexion');
  });

  it('propose la déconnexion, et aucun lien de connexion, une fois connecté', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(COACH);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('a[routerLink="/login"]')).toBeFalsy();
    expect(compiled.textContent).toContain('Déconnexion');
  });

  it('n’affiche ni « Espace coach » ni « Bureau admin » pour un visiteur non connecté', async () => {
    const fakeAuth = new FakeAuthService();
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('a[routerLink="/espace-coach"]')).toBeFalsy();
    expect(compiled.querySelector('a[routerLink="/bureau-admin"]')).toBeFalsy();
  });

  it('affiche « Espace coach » mais pas « Bureau admin » pour un coach', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(COACH);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('a[routerLink="/espace-coach"]')).toBeTruthy();
    expect(compiled.querySelector('a[routerLink="/bureau-admin"]')).toBeFalsy();
  });

  it('affiche « Bureau admin » mais pas « Espace coach » pour un bureau-admin sans rôle coach (rôles indépendants)', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(ADMIN);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('a[routerLink="/espace-coach"]')).toBeFalsy();
    expect(compiled.querySelector('a[routerLink="/bureau-admin"]')).toBeTruthy();
  });

  it('n’affiche pas « Comptes » pour un coach', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(COACH);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('[data-testid="nav-comptes"]')).toBeFalsy();
  });

  it('affiche « Comptes » pour un bureau-admin', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(ADMIN);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('[data-testid="nav-comptes"]')).toBeTruthy();
  });

  it('la déconnexion appelle AuthService.logout() et ramène vers l’accueil', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(COACH);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();
    fixture.detectChanges();

    const logoutButton = (fixture.nativeElement as HTMLElement).querySelector(
      'button[data-testid="logout"]',
    ) as HTMLButtonElement;
    logoutButton.click();
    fixture.detectChanges();

    expect(fakeAuth.logout).toHaveBeenCalled();
    expect(navigateSpy).toHaveBeenCalledWith('/');
  });

  it('n’utilise aucune icône Material (glyphe de police retirée pour RGPD) dans les nouveaux liens de session', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(ADMIN);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const sessionSection = compiled.querySelector(
      '[data-testid="session-nav"]',
    ) as HTMLElement;
    expect(sessionSection).toBeTruthy();
    expect(sessionSection.querySelector('mat-icon')).toBeFalsy();
  });
});
