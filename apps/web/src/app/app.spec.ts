import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { App } from './app';
import { appConfig } from './app.config';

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
