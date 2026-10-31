import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideBrandIcons } from '../../shared/brand-icons';
import { DEFAULT_SITE_DATA, SITE_DATA, SiteData } from '../../shared/site-data';
import { Home } from './home';

describe('Home — identité et Venir au club', () => {
  function render(data: Partial<SiteData> = {}): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SITE_DATA,
          useValue: {
            ...DEFAULT_SITE_DATA,
            mapUrl: 'https://maps.example/x',
            ...data,
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('le h1 est le lockup sombre avec l’alt « Pumas de Pau » et la ligne d’identité suit', () => {
    const el = render();
    const logo = el.querySelector<HTMLImageElement>('h1 img');
    expect(logo?.getAttribute('src')).toBe('/theme/logo/pumas-lockup-dark.svg');
    expect(logo?.getAttribute('alt')).toBe('Pumas de Pau');
    expect(el.querySelector('.hero__line')?.textContent?.trim()).toBe(
      'Club de baseball et softball · Pumas de Pau',
    );
  });

  it('avec disciplines, le filet doré précède la ligne d’identité', () => {
    const el = render();
    expect(el.querySelector('.hero__rule + .hero__line')).not.toBeNull();
  });

  it('sans disciplines, la ligne d’identité et le filet doré sont absents', () => {
    const el = render({ disciplines: undefined });
    expect(el.querySelector('.hero__line')).toBeNull();
    expect(el.querySelector('.hero__rule')).toBeNull();
  });

  it('n’affiche aucun slogan : le texte de la page hors sections se limite au nom, à la ligne d’identité et aux titres de section', () => {
    const el = render();
    const text = el.textContent ?? '';
    expect(text).not.toContain('en construction');
    expect(text).not.toContain('Site en construction');
    expect(
      el.querySelector('.hero')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('Club de baseball et softball · Pumas de Pau');
    expect(el.querySelector('#visit-title')?.textContent?.trim()).toBe(
      'Venir au club',
    );
  });

  it('Venir au club : adresse, lien carte en nouvel onglet, e-mail en mailto', () => {
    const el = render();
    const visit = el.querySelector('.visit');
    expect(visit?.textContent).toContain(DEFAULT_SITE_DATA.address);
    const map = visit?.querySelector<HTMLAnchorElement>('.visit__map');
    expect(map?.getAttribute('href')).toBe('https://maps.example/x');
    expect(map?.getAttribute('target')).toBe('_blank');
    expect(map?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(map?.textContent).toContain('Voir sur la carte');
    expect(map?.querySelector('mat-icon[iconPositionEnd]')).not.toBeNull();
    const mail = visit?.querySelector<HTMLAnchorElement>('.visit__mail');
    expect(mail?.getAttribute('href')).toBe(
      `mailto:${DEFAULT_SITE_DATA.email}`,
    );
    expect(mail?.textContent).toContain(DEFAULT_SITE_DATA.email);
  });

  it('par défaut, le lien carte ouvre Google Maps sur l’adresse du club', () => {
    const mapUrl = new URL(DEFAULT_SITE_DATA.mapUrl ?? '');
    expect(mapUrl.origin + mapUrl.pathname).toBe(
      'https://www.google.com/maps/search/',
    );
    expect(mapUrl.searchParams.get('api')).toBe('1');
    expect(mapUrl.searchParams.get('query')).toBe(DEFAULT_SITE_DATA.address);
  });

  it('sans mapUrl, le lien carte est absent ; sans email, le lien e-mail est absent', () => {
    expect(
      render({ mapUrl: undefined }).querySelector('.visit__map'),
    ).toBeNull();
    TestBed.resetTestingModule();
    expect(
      render({ email: undefined }).querySelector('.visit__mail'),
    ).toBeNull();
  });

  it('ne porte ni <main> ni bouton Espace club', () => {
    const el = render();
    expect(el.querySelector('main')).toBeNull();
    expect(el.textContent).not.toContain('Espace club');
  });
});

describe('Home — indépendance des zones', () => {
  const POSTS_URL = '/api/social/posts?limit=3';
  const EVENTS_URL = '/api/public/events';
  const EVENTS = {
    from: '2026-10-31T14:05',
    to: '2026-11-06T23:59',
    events: [
      {
        id: 'e1',
        type: 'entrainement',
        title: 'Entraînement 12U',
        teamName: '12U',
        startsAt: '2026-10-31T18:00',
        endsAt: '2026-10-31T20:00',
        location: null,
      },
    ],
  };
  const POSTS = {
    posts: [
      {
        id: 'p1',
        publishedAt: '2026-10-28T10:00:00.000Z',
        title: 'Titre p1',
        text: 'Texte p1',
        images: [],
        links: [{ network: 'facebook', permalink: 'https://fb.example/p1' }],
      },
    ],
  };

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        { provide: SITE_DATA, useValue: DEFAULT_SITE_DATA },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideBrandIcons(),
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    return {
      fixture,
      http: TestBed.inject(HttpTestingController),
      el: fixture.nativeElement as HTMLElement,
    };
  }

  it('l’échec des publications ne masque pas la semaine, et inversement', () => {
    const failedPosts = setup();
    failedPosts.http
      .expectOne(POSTS_URL)
      .flush({}, { status: 502, statusText: 'x' });
    failedPosts.http.expectOne(EVENTS_URL).flush(EVENTS);
    failedPosts.fixture.detectChanges();
    expect(
      failedPosts.el.querySelector('[data-testid="week-day"]'),
    ).not.toBeNull();
    expect(failedPosts.el.querySelector('.news__fallback')).not.toBeNull();

    TestBed.resetTestingModule();
    const failedEvents = setup();
    failedEvents.http.expectOne(POSTS_URL).flush(POSTS);
    failedEvents.http
      .expectOne(EVENTS_URL)
      .flush({}, { status: 500, statusText: 'x' });
    failedEvents.fixture.detectChanges();
    expect(
      failedEvents.el.querySelector('[data-testid="news-main"]'),
    ).not.toBeNull();
    expect(
      failedEvents.el.querySelector('.week__message')?.textContent,
    ).toContain("L'agenda est indisponible");
  });
});
