import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { LOCAL_CLUB_URL } from '@pumas/shared-contracts';
import { HOSTNAME } from '../../club-url';
import {
  DEFAULT_NAV_ENTRIES,
  NAV_ENTRIES,
  NavEntry,
} from '../../core/navigation/nav-entries';
import { DEFAULT_SITE_DATA, SITE_DATA } from '../../shared/site-data';
import { SiteHeader } from './site-header';

const FIVE_ENTRIES: NavEntry[] = [
  { label: 'Accueil', path: '/' },
  { label: 'Entraînements', path: '/entrainements' },
  { label: 'Calendrier', path: '/calendrier' },
  { label: 'Inscriptions', path: '/inscriptions' },
  { label: 'Contacts', path: '/contacts' },
];

describe('SiteHeader (en-tête)', () => {
  function render(
    opts: { entries?: NavEntry[]; hostname?: string; clubName?: string } = {},
  ) {
    const entries = opts.entries ?? [FIVE_ENTRIES[0]];
    TestBed.configureTestingModule({
      providers: [
        { provide: NAV_ENTRIES, useValue: entries },
        ...(opts.clubName
          ? [
              {
                provide: SITE_DATA,
                useValue: { ...DEFAULT_SITE_DATA, clubName: opts.clubName },
              },
            ]
          : []),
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
    // One accessible name, on the link: the blazon is decorative next to it.
    expect(home?.getAttribute('aria-label')).toBe('Pumas de Pau, accueil');
    expect(home?.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(home?.textContent).toContain('Pumas de Pau');
  });

  it('le nom du club vient de SITE_DATA', () => {
    const { el } = render({ clubName: 'Club X' });
    const home = el.querySelector('a[href="/"]');
    expect(home?.getAttribute('aria-label')).toBe('Club X, accueil');
    expect(home?.textContent).toContain('Club X');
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

  it('l’entrée reste active avec des paramètres de requête', async () => {
    const { fixture, el } = render({ entries: FIVE_ENTRIES });
    const harness = await RouterTestingHarness.create('/calendrier?equipe=12U');
    harness.detectChanges();
    fixture.detectChanges();
    const active = el.querySelectorAll('nav a[aria-current="page"]');
    expect(active.length).toBe(1);
    expect(active[0].textContent?.trim()).toBe('Calendrier');
  });

  it('avec les entrées par défaut, le menu est visible : Accueil, Calendrier, Inscription, Boutique puis Partenaires', () => {
    const { el } = render({ entries: [...DEFAULT_NAV_ENTRIES] });
    const links = el.querySelectorAll('nav[aria-label="Menu principal"] a');
    expect(Array.from(links).map((a) => a.textContent?.trim())).toEqual([
      'Accueil',
      'Calendrier',
      'Inscription',
      'Boutique',
      'Partenaires',
    ]);
    expect(el.querySelector('button[data-testid="nav-toggle"]')).toBeTruthy();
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
