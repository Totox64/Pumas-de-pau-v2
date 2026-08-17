import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { UserDto } from '@pumas/shared-contracts';
import { App } from './app';
import { appConfig } from './app.config';
import { AuthService } from './core/auth/auth.service';

/**
 * Double de test pour `BreakpointObserver` : permet de piloter explicitement
 * si le viewport est considere "handset" (mobile) sans dependre de
 * `window.matchMedia` (non fiable sous jsdom).
 */
class FakeBreakpointObserver {
  constructor(private readonly matches: boolean) {}

  observe() {
    return of({ matches: this.matches, breakpoints: {} });
  }
}

function configureTestBed(isHandset: boolean): void {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      ...appConfig.providers,
      {
        provide: BreakpointObserver,
        useValue: new FakeBreakpointObserver(isHandset),
      },
    ],
  });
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

  it('affiche le titre de l’application dans la toolbar', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('mat-toolbar')?.textContent).toContain(
      'Pumas de Pau',
    );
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

  it('est en mode "side", toujours ouvert, au-dessus du seuil handset', async () => {
    configureTestBed(false);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['sidenavMode']()).toBe('side');
    expect(fixture.componentInstance['sidenavOpened']()).toBe(true);
  });
});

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

/** Double minimal d'`AuthService`, pilotable par test (shell, US-001). */
class FakeAuthService {
  private user: UserDto | null = null;
  readonly logout = vi.fn().mockReturnValue(of(undefined));

  setUser(user: UserDto | null): void {
    this.user = user;
  }

  currentUser(): UserDto | null {
    return this.user;
  }

  circle(): string {
    return this.user?.role ?? 'public';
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

describe('App — navigation conditionnelle par cercle (US-001)', () => {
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

  it('affiche « Espace coach » mais pas « Bureau admin » pour un coach-staff', async () => {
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

  it('affiche « Espace coach » et « Bureau admin » pour un bureau-admin', async () => {
    const fakeAuth = new FakeAuthService();
    fakeAuth.setUser(ADMIN);
    configureShellAuthTestBed(fakeAuth);
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('a[routerLink="/espace-coach"]')).toBeTruthy();
    expect(compiled.querySelector('a[routerLink="/bureau-admin"]')).toBeTruthy();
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
