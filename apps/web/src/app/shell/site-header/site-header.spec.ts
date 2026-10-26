import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HOSTNAME, LOCAL_CLUB_URL } from '../../club-url';
import { NAV_ENTRIES, NavEntry } from '../../core/navigation/nav-entries';
import { SiteHeader } from './site-header';

const FIVE_ENTRIES: NavEntry[] = [
  { label: 'Accueil', path: '/' },
  { label: 'Entraînements', path: '/entrainements' },
  { label: 'Calendrier', path: '/calendrier' },
  { label: 'Inscriptions', path: '/inscriptions' },
  { label: 'Contacts', path: '/contacts' },
];

describe('SiteHeader (en-tête)', () => {
  function render(opts: { entries?: NavEntry[]; hostname?: string } = {}) {
    const entries = opts.entries ?? [FIVE_ENTRIES[0]];
    TestBed.configureTestingModule({
      providers: [
        { provide: NAV_ENTRIES, useValue: entries },
        provideRouter(
          entries.map((e) => ({ path: e.path.slice(1), children: [] })),
        ),
        ...(opts.hostname
          ? [{ provide: HOSTNAME, useValue: opts.hostname }]
          : []),
      ],
    });
    const fixture = TestBed.createComponent(SiteHeader);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('le logo et le nom mènent à l’accueil', () => {
    const { el } = render();
    const home = el.querySelector('a[href="/"]');
    expect(
      home?.querySelector('img[alt="Pumas de Pau, accueil"]'),
    ).toBeTruthy();
    expect(home?.textContent).toContain('Pumas de Pau');
  });

  it('le bouton Espace club pointe vers l’hôte club dérivé', () => {
    const { el } = render({ hostname: 'dev.pumasdepau.totoshomelab.com' });
    const club = el.querySelector('a[data-testid="club-link"]');
    expect(club?.getAttribute('href')).toBe(
      'https://dev.club.pumasdepau.totoshomelab.com',
    );
  });

  it('sans label pumasdepau, le bouton Espace club pointe vers localhost:4200', () => {
    const { el } = render();
    expect(
      el.querySelector('a[data-testid="club-link"]')?.getAttribute('href'),
    ).toBe(LOCAL_CLUB_URL);
  });

  it('avec une seule entrée, ni menu ni bouton menu', () => {
    const { el } = render();
    expect(el.querySelector('nav[aria-label="Menu principal"]')).toBeNull();
    expect(el.querySelector('button[data-testid="nav-toggle"]')).toBeNull();
  });

  it('avec plusieurs entrées, le menu liste chaque entrée et marque l’active', async () => {
    const { fixture, el } = render({ entries: FIVE_ENTRIES });
    expect(
      el.querySelectorAll('nav[aria-label="Menu principal"] a').length,
    ).toBe(5);
    const harness = await RouterTestingHarness.create('/calendrier');
    harness.detectChanges();
    fixture.detectChanges();
    const active = el.querySelectorAll('nav a[aria-current="page"]');
    expect(active.length).toBe(1);
    expect(active[0].textContent?.trim()).toBe('Calendrier');
  });

  it('le bouton menu ouvre et ferme le panneau (aria-expanded, icônes menu/close)', () => {
    const { fixture, el } = render({ entries: FIVE_ENTRIES });
    const toggle = el.querySelector(
      'button[data-testid="nav-toggle"]',
    ) as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.querySelector('mat-icon')?.textContent?.trim()).toBe('menu');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.querySelector('mat-icon')?.textContent?.trim()).toBe('close');
    expect(el.querySelector('nav.site-header__nav--open')).toBeTruthy();
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.querySelector('mat-icon')?.textContent?.trim()).toBe('menu');
  });

  it('choisir une entrée ou appuyer sur Escape ferme le panneau', () => {
    const { fixture, el } = render({ entries: FIVE_ENTRIES });
    const toggle = el.querySelector(
      'button[data-testid="nav-toggle"]',
    ) as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    (el.querySelector('nav a:nth-child(2)') as HTMLAnchorElement).click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('Escape dans le panneau ouvert rend le focus au bouton menu', () => {
    const { fixture, el } = render({ entries: FIVE_ENTRIES });
    const toggle = el.querySelector(
      'button[data-testid="nav-toggle"]',
    ) as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    const link = el.querySelector('nav a:nth-child(3)') as HTMLAnchorElement;
    link.focus();
    expect(document.activeElement).toBe(link);
    link.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });
});
