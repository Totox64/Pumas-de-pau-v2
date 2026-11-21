import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HELLOASSO_SANDBOX } from '@pumas/helloasso-embed';
import type { OpenShop, ShopDto } from '@pumas/shared-contracts';
import { SITE_URL } from '../../core/navigation/site-url';
import { Shop } from './shop';

const URL = '/api/shop';
const SHOP_URL =
  'https://www.helloasso.com/associations/pumas-de-pau/boutiques/automne';
const SHOP: OpenShop = {
  title: 'Boutique Pumas de Pau automne 2026',
  url: SHOP_URL,
  widgetUrl: `${SHOP_URL}/widget`,
  salesEndAt: '2026-11-29T22:59:00.000Z',
};
const CLOSED_TEXT = 'La boutique est fermée pour le moment.';
const ERROR_TEXT = 'La boutique est indisponible pour le moment.';
const PRIVACY_URL = 'https://pumasdepau.com/confidentialite';

describe('Shop (page Boutique de l’espace club)', () => {
  let fixture: ComponentFixture<Shop>;
  let el: HTMLElement;
  let http: HttpTestingController;

  function render(sandbox = false): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SITE_URL, useValue: 'https://pumasdepau.com' },
        { provide: HELLOASSO_SANDBOX, useValue: sandbox },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Shop);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  function respond(body: ShopDto): void {
    http.expectOne(URL).flush(body);
    fixture.detectChanges();
  }

  function respondOpen(shop: OpenShop = SHOP): void {
    respond({ status: 'open', shop });
  }

  function fail(status: number): void {
    http
      .expectOne(URL)
      .flush(
        { error: { code: 'X', message: 'x' } },
        { status, statusText: 'x' },
      );
    fixture.detectChanges();
  }

  function text(): string {
    return (el.textContent ?? '').replace(/\s+/g, ' ');
  }

  // Visible text of an element, Material icon ligatures left out.
  function visibleText(node: Element): string {
    const copy = node.cloneNode(true) as Element;
    copy.querySelectorAll('mat-icon').forEach((icon) => icon.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  function icons(): string[] {
    return Array.from(el.querySelectorAll('.shop mat-icon')).map(
      (icon) => icon.textContent?.trim() ?? '',
    );
  }

  function busyZone(): Element | null {
    return el.querySelector('[aria-busy]');
  }

  function linkTo(label: string): HTMLAnchorElement | undefined {
    return Array.from(
      el.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'),
    ).find((a) => visibleText(a) === label);
  }

  function fallbackLink(): HTMLAnchorElement | undefined {
    return linkTo('Ouvrir la boutique sur HelloAsso');
  }

  function privacyLink(): HTMLAnchorElement | undefined {
    return linkTo('Politique de confidentialité');
  }

  function expectSingleH1(): void {
    const titles = el.querySelectorAll('h1');
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Boutique');
  }

  function expectNothingButNotice(): void {
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.querySelector('pumas-helloasso-embed')).toBeNull();
    expect(el.querySelectorAll('a')).toHaveLength(0);
    expect(el.querySelector('[data-testid="shop-campaign"]')).toBeNull();
    expect(text()).not.toContain('@');
  }

  afterEach(() => {
    http.verify();
  });

  describe('chargement', () => {
    it('avant la réponse : zone occupée, deux squelettes masqués, rien d’autre', () => {
      render();
      expectSingleH1();
      expect(busyZone()?.getAttribute('aria-busy')).toBe('true');
      const skeletons = el.querySelectorAll('[data-testid="shop-skeleton"]');
      expect(skeletons).toHaveLength(2);
      skeletons.forEach((s) =>
        expect(s.getAttribute('aria-hidden')).toBe('true'),
      );
      expect(el.querySelector('iframe')).toBeNull();
      expect(el.querySelectorAll('a')).toHaveLength(0);
      expect(text()).not.toContain(CLOSED_TEXT);
      expect(text()).not.toContain(ERROR_TEXT);
      respondOpen();
    });
  });

  describe('boutique ouverte', () => {
    it('annonce la campagne : sur-titre, titre en h2, date de fin des ventes', () => {
      render();
      respondOpen();
      expectSingleH1();
      expect(busyZone()?.getAttribute('aria-busy')).toBe('false');
      expect(el.querySelectorAll('[data-testid="shop-skeleton"]')).toHaveLength(
        0,
      );
      const campaign = el.querySelector('[data-testid="shop-campaign"]');
      expect(campaign?.textContent).toContain('Campagne en cours');
      expect(campaign?.querySelector('h2')?.textContent?.trim()).toBe(
        'Boutique Pumas de Pau automne 2026',
      );
      expect(text()).toContain(
        "Commandes ouvertes jusqu'au dimanche 29 novembre 2026",
      );
      expect(icons()).toContain('event');
    });

    it('intègre la boutique HelloAsso dans une seule iframe vers widgetUrl', () => {
      render();
      respondOpen();
      const frames = el.querySelectorAll('iframe');
      expect(frames).toHaveLength(1);
      expect(frames[0].getAttribute('src')).toBe(SHOP.widgetUrl);
      expect(frames[0].getAttribute('title')).toBe('Boutique HelloAsso');
    });

    it('sans date de fin des ventes : ni ligne « Commandes ouvertes » ni icône event', () => {
      render();
      respondOpen({ ...SHOP, salesEndAt: undefined });
      expect(text()).not.toContain('Commandes ouvertes');
      expect(icons()).not.toContain('event');
      expect(el.querySelector('iframe')).not.toBeNull();
    });

    it('propose le lien de secours vers la boutique sur HelloAsso, dans un nouvel onglet', () => {
      render();
      respondOpen();
      const link = fallbackLink();
      expect(link).toBeDefined();
      expect(link?.getAttribute('href')).toBe(SHOP_URL);
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link?.querySelector('mat-icon')?.textContent?.trim()).toBe(
        'open_in_new',
      );
    });

    it('propose la politique de confidentialité de la vitrine, dans un nouvel onglet', () => {
      render();
      respondOpen();
      const link = privacyLink();
      expect(link).toBeDefined();
      expect(link?.getAttribute('href')).toBe(PRIVACY_URL);
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('n’affiche pas de lien de secours pour une url hors HelloAsso', () => {
      render();
      respondOpen({ ...SHOP, url: 'https://evil.example/boutique' });
      expect(fallbackLink()).toBeUndefined();
      expect(el.querySelector('a[href*="evil.example"]')).toBeNull();
      expect(el.querySelector('iframe')).not.toBeNull();
      expect(privacyLink()).toBeDefined();
    });
  });

  describe('hôte sandbox', () => {
    const SANDBOX_URL =
      'https://www.helloasso-sandbox.com/associations/pumas/boutiques/automne';
    const SANDBOX_SHOP: OpenShop = {
      ...SHOP,
      url: SANDBOX_URL,
      widgetUrl: `${SANDBOX_URL}/widget`,
    };

    it('ng serve l’accepte : iframe et lien de secours', () => {
      render(true);
      respondOpen(SANDBOX_SHOP);
      expect(el.querySelector('iframe')?.getAttribute('src')).toBe(
        SANDBOX_SHOP.widgetUrl,
      );
      expect(fallbackLink()?.getAttribute('href')).toBe(SANDBOX_URL);
    });

    it('le build déployé le refuse : indisponible, ni iframe ni lien', () => {
      render();
      respondOpen(SANDBOX_SHOP);
      expect(text()).toContain(ERROR_TEXT);
      expectNothingButNotice();
    });

    it('le build déployé refuse un lien sandbox sous un widget de production', () => {
      render();
      respondOpen({ ...SHOP, url: SANDBOX_URL });
      expect(el.querySelector('iframe')).not.toBeNull();
      expect(fallbackLink()).toBeUndefined();
    });
  });

  describe('boutique fermée', () => {
    it('affiche le message seul : ni boutique, ni lien, ni campagne, ni contact', () => {
      render();
      respond({ status: 'closed' });
      expectSingleH1();
      expect(busyZone()?.getAttribute('aria-busy')).toBe('false');
      expect(text()).toContain(CLOSED_TEXT);
      expect(icons()).toEqual(['store']);
      expectNothingButNotice();
    });
  });

  describe('boutique indisponible', () => {
    it.each([401, 403, 500, 502, 503])(
      'réponse %i : message seul, sans code ni nouvel essai',
      (status) => {
        render();
        fail(status);
        expectSingleH1();
        expect(text()).toContain(ERROR_TEXT);
        expect(text()).not.toContain(String(status));
        expect(icons()).toEqual(['error_outline']);
        expectNothingButNotice();
        http.expectNone(URL);
      },
    );

    it('erreur réseau : même message, sans nouvel essai', () => {
      render();
      http.expectOne(URL).error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(text()).toContain(ERROR_TEXT);
      expect(busyZone()?.getAttribute('aria-busy')).toBe('false');
      expect(icons()).toEqual(['error_outline']);
      expectNothingButNotice();
      http.expectNone(URL);
    });

    it.each([
      ['hors HelloAsso', 'https://evil.example/widget'],
      ['en http', 'http://www.helloasso.com/widget'],
      ['illisible', 'pas une url'],
    ])(
      'widget %s : indisponible, sans campagne ni cadre vide',
      (_label, widgetUrl) => {
        render();
        respondOpen({ ...SHOP, widgetUrl });
        expect(text()).toContain(ERROR_TEXT);
        expect(icons()).toEqual(['error_outline']);
        expectNothingButNotice();
      },
    );
  });
});
