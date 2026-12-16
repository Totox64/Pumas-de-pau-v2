import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { SocialPost } from '@pumas/shared-contracts';
import { provideBrandIcons } from '../../shared/brand-icons';
import { DEFAULT_SITE_DATA, SITE_DATA, SiteData } from '../../shared/site-data';
import { NewsSection } from './news-section';

const URL = '/api/social/posts?limit=3';

function post(overrides: Partial<SocialPost> & { id: string }): SocialPost {
  return {
    publishedAt: '2026-10-28T23:30:00.000Z',
    title: `Titre ${overrides.id}`,
    text: `Texte ${overrides.id}`,
    images: [`https://cdn.example/${overrides.id}.jpg`],
    links: [
      { network: 'facebook', permalink: `https://fb.example/${overrides.id}` },
    ],
    ...overrides,
  };
}

const MAIN = post({
  id: 'p1',
  links: [
    { network: 'facebook', permalink: 'https://fb.example/p1' },
    { network: 'instagram', permalink: 'https://ig.example/p1' },
  ],
});
const SECOND = post({ id: 'p2' });
const THIRD = post({ id: 'p3', images: [] });
const NO_TEXT = post({ id: 'p4', images: [], text: '' });

describe('NewsSection', () => {
  function setup(data: Partial<SiteData> = {}) {
    TestBed.configureTestingModule({
      providers: [
        { provide: SITE_DATA, useValue: { ...DEFAULT_SITE_DATA, ...data } },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideBrandIcons(),
      ],
    });
    const fixture = TestBed.createComponent(NewsSection);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, http, el };
  }

  function answer(posts: SocialPost[]) {
    const s = setup();
    s.http.expectOne(URL).flush({ posts });
    s.fixture.detectChanges();
    return s;
  }

  it('pendant la requête, affiche les squelettes', () => {
    const { el } = setup();
    expect(el.querySelectorAll('[data-testid="news-skeleton"]').length).toBe(3);
    expect(el.querySelector('h2')?.textContent).toContain('Actualités');
  });

  it('trois posts : une carte principale et deux secondaires, titre, date en heure du club, clic vers le premier permalien en nouvel onglet', () => {
    const { el } = answer([MAIN, SECOND, THIRD]);
    expect(el.querySelector('[data-testid="news-skeleton"]')).toBeNull();
    const main = el.querySelector('article[data-testid="news-main"]');
    const cover = main?.querySelector<HTMLAnchorElement>('a.news__cover');
    expect(cover?.getAttribute('href')).toBe('https://fb.example/p1');
    expect(cover?.getAttribute('target')).toBe('_blank');
    expect(cover?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(main?.querySelector('h3')?.textContent).toBe('Titre p1');
    expect(main?.textContent).toContain('29 octobre 2026');
    const secondary = el.querySelectorAll<HTMLAnchorElement>(
      '[data-testid="news-secondary"]',
    );
    expect(secondary.length).toBe(2);
    expect(secondary[0].getAttribute('href')).toBe('https://fb.example/p2');
    expect(secondary[0].getAttribute('target')).toBe('_blank');
    expect(secondary[0].getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('la grande carte va à la plus récente publication avec photo ; les autres suivent dans l’ordre reçu', () => {
    const { el } = answer([THIRD, NO_TEXT, SECOND]);
    const main = el.querySelector('[data-testid="news-main"]');
    expect(main?.querySelector('a.news__cover')?.getAttribute('href')).toBe(
      'https://fb.example/p2',
    );
    expect(main?.querySelector('img')).not.toBeNull();
    const secondary = el.querySelectorAll('[data-testid="news-secondary"]');
    expect(Array.from(secondary, (a) => a.getAttribute('href'))).toEqual([
      'https://fb.example/p3',
      'https://fb.example/p4',
    ]);
  });

  it('la carte principale porte une pastille par réseau avec le libellé accessible', () => {
    const { el } = answer([MAIN, SECOND, THIRD]);
    const main = el.querySelector('[data-testid="news-main"]');
    const fb = main?.querySelector<HTMLAnchorElement>(
      'a[aria-label="Voir sur Facebook"]',
    );
    const ig = main?.querySelector<HTMLAnchorElement>(
      'a[aria-label="Voir sur Instagram"]',
    );
    expect(fb?.getAttribute('href')).toBe('https://fb.example/p1');
    expect(ig?.getAttribute('href')).toBe('https://ig.example/p1');
    expect(ig?.getAttribute('target')).toBe('_blank');
    expect(ig?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(main?.querySelector('a.news__cover a')).toBeNull();
    expect(main?.querySelectorAll('a[aria-label]').length).toBe(2);
  });

  it('une carte sans image n’a pas d’<img> ; une carte secondaire sans image montre le texte', () => {
    const { el } = answer([MAIN, THIRD, SECOND]);
    const [noImage, withImage] = Array.from(
      el.querySelectorAll('[data-testid="news-secondary"]'),
    );
    expect(noImage.querySelector('img')).toBeNull();
    expect(noImage.querySelector('p')?.textContent).toBe('Texte p3');
    expect(withImage.querySelector('img')).not.toBeNull();
    expect(withImage.querySelector('p')).toBeNull();
  });

  it('les blocs <h3> et <p> ne sont pas imbriqués dans un <span>', () => {
    const { el } = answer([MAIN, THIRD]);
    expect(el.querySelector('span h3, span p')).toBeNull();
  });

  it('la carte principale sans image est marquée « texte seul », avec image elle ne l’est pas', () => {
    const withImage = answer([MAIN, SECOND]).el;
    expect(
      withImage
        .querySelector('[data-testid="news-main"]')
        ?.classList.contains('news__main--text'),
    ).toBe(false);
    TestBed.resetTestingModule();
    const noImage = answer([NO_TEXT, THIRD]).el;
    expect(
      noImage
        .querySelector('[data-testid="news-main"]')
        ?.classList.contains('news__main--text'),
    ).toBe(true);
  });

  it('un texte vide ne rend aucun <p>, sur la carte principale', () => {
    const { el } = answer([NO_TEXT, THIRD]);
    const card = el.querySelector('[data-testid="news-main"]');
    expect(card?.querySelector('img')).toBeNull();
    expect(card?.querySelector('p')).toBeNull();
  });

  it('un texte vide ne rend aucun <p>, sur une carte secondaire sans image', () => {
    const { el } = answer([MAIN, NO_TEXT]);
    const card = el.querySelector('[data-testid="news-secondary"]');
    expect(card?.querySelector('img')).toBeNull();
    expect(card?.querySelector('p')).toBeNull();
  });

  it('un post sans légende (titre vide) ne rend aucun <h3> vide, sur les deux types de carte', () => {
    const { el } = answer([
      post({ id: 'p5', title: '' }),
      post({ id: 'p6', title: '' }),
    ]);
    expect(el.querySelector('h3')).toBeNull();
    expect(
      el.querySelector('[data-testid="news-main"] img')?.getAttribute('alt'),
    ).toBe('');
    expect(
      el
        .querySelector('[data-testid="news-secondary"] img')
        ?.getAttribute('alt'),
    ).toBe('');
  });

  it('l’image principale est chargée sans lazy, les secondaires en lazy, toutes avec referrerpolicy=no-referrer et decoding=async ; alt = titre', () => {
    const { el } = answer([MAIN, SECOND, THIRD]);
    const main = el.querySelector<HTMLImageElement>(
      '[data-testid="news-main"] img',
    );
    expect(main?.getAttribute('loading')).toBeNull();
    expect(main?.getAttribute('src')).toBe('https://cdn.example/p1.jpg');
    expect(main?.getAttribute('alt')).toBe('Titre p1');
    const second = el.querySelector<HTMLImageElement>(
      '[data-testid="news-secondary"] img',
    );
    expect(second?.getAttribute('loading')).toBe('lazy');
    expect(second?.getAttribute('alt')).toBe('Titre p2');
    for (const img of [main, second]) {
      expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer');
      expect(img?.getAttribute('decoding')).toBe('async');
    }
  });

  describe('repli', () => {
    function expectFallback(el: HTMLElement) {
      expect(el.textContent).toContain(
        'Les publications du club sont sur Facebook et Instagram.',
      );
      const links = el.querySelectorAll<HTMLAnchorElement>('.news__fallback a');
      expect(links.length).toBe(2);
      expect(links[0].getAttribute('href')).toBe(DEFAULT_SITE_DATA.facebookUrl);
      expect(links[1].getAttribute('href')).toBe(
        DEFAULT_SITE_DATA.instagramUrl,
      );
      for (const link of Array.from(links)) {
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      }
      expect(el.querySelector('[data-testid="news-main"]')).toBeNull();
      expect(el.querySelector('[data-testid="news-skeleton"]')).toBeNull();
      expect(el.textContent).not.toMatch(/50[23]|SOCIAL_|erreur/i);
    }

    it('0 post', () => {
      const { el } = answer([]);
      expectFallback(el);
    });

    it.each([
      [502, 'SOCIAL_UPSTREAM_UNAVAILABLE'],
      [503, 'SOCIAL_NOT_CONFIGURED'],
    ])('erreur HTTP %i', (status, code) => {
      const { http, fixture, el } = setup();
      http
        .expectOne(URL)
        .flush({ error: { code } }, { status, statusText: 'x' });
      fixture.detectChanges();
      expectFallback(el);
    });

    it('erreur réseau', () => {
      const { http, fixture, el } = setup();
      http.expectOne(URL).error(new ProgressEvent('error'));
      fixture.detectChanges();
      expectFallback(el);
    });

    it('un lien dont l’URL du site est absente est masqué', () => {
      const { http, fixture, el } = setup({ instagramUrl: undefined });
      http.expectOne(URL).flush({ posts: [] });
      fixture.detectChanges();
      const links = el.querySelectorAll('.news__fallback a');
      expect(links.length).toBe(1);
      expect(links[0].textContent).toContain('Facebook');
    });
  });

  it('un seul post : carte principale seule, aucun emplacement secondaire', () => {
    const { el } = answer([MAIN]);
    expect(el.querySelector('[data-testid="news-main"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="news-secondary"]')).toBeNull();
    expect(el.querySelector('.news__side')).toBeNull();
  });
});
