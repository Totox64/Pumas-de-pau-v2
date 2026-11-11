import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { PublicShop, PublicShopDto } from '@pumas/shared-contracts';
import { environment } from '../../../environments/environment';
import { environment as deployedEnvironment } from '../../../environments/environment.prod';
import {
  DEFAULT_SITE_DATA,
  SITE_DATA,
  type SiteData,
} from '../../shared/site-data';
import { ShopPage } from './shop-page';

const URL = '/api/public/shop';
const SHOP_URL =
  'https://www.helloasso.com/associations/pumas-de-pau/boutiques/automne';
const SHOP: PublicShop = {
  title: 'Boutique Pumas de Pau automne 2026',
  url: SHOP_URL,
  widgetUrl: `${SHOP_URL}/widget`,
  salesEndAt: '2026-11-29T22:59:00.000Z',
};
const CLOSED_TEXT = 'La boutique est fermée pour le moment.';
const ERROR_TEXT = 'La boutique est indisponible pour le moment.';
const CONTACT_TEXT = 'Pour toute question, écrivez-nous à paupumas@gmail.com';

describe('ShopPage', () => {
  let fixture: ComponentFixture<ShopPage>;
  let el: HTMLElement;
  let http: HttpTestingController;

  function render(siteData: SiteData = DEFAULT_SITE_DATA): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SITE_DATA, useValue: siteData },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShopPage);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  function respond(body: PublicShopDto): void {
    http.expectOne(URL).flush(body);
    fixture.detectChanges();
  }

  function respondOpen(shop: PublicShop = SHOP): void {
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
    return Array.from(el.querySelectorAll('mat-icon')).map(
      (icon) => icon.textContent?.trim() ?? '',
    );
  }

  function busyZone(): Element | null {
    return el.querySelector('[aria-busy]');
  }

  function fallbackLink(): HTMLAnchorElement | null {
    return el.querySelector('a[target="_blank"]');
  }

  function expectSingleH1(): void {
    const titles = el.querySelectorAll('h1');
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Boutique');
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
      expect(fallbackLink()).toBeNull();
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

    it('intègre la boutique HelloAsso dans une iframe vers widgetUrl', () => {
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
      expect(link).not.toBeNull();
      expect(visibleText(link as HTMLAnchorElement)).toBe(
        'Ouvrir la boutique sur HelloAsso',
      );
      expect(link?.getAttribute('href')).toBe(SHOP_URL);
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link?.querySelector('mat-icon')?.textContent?.trim()).toBe(
        'open_in_new',
      );
    });

    it('n’affiche pas de lien de secours pour une url hors HelloAsso', () => {
      render();
      respondOpen({ ...SHOP, url: 'https://evil.example/boutique' });
      expect(fallbackLink()).toBeNull();
      expect(el.querySelector('a[href*="evil.example"]')).toBeNull();
      expect(el.querySelector('iframe')).not.toBeNull();
    });
  });

  describe('hôte sandbox', () => {
    const SANDBOX_URL =
      'https://www.helloasso-sandbox.com/associations/pumas/boutiques/automne';
    const SANDBOX_SHOP: PublicShop = {
      ...SHOP,
      url: SANDBOX_URL,
      widgetUrl: `${SANDBOX_URL}/widget`,
    };
    const devFlag = environment.helloAssoSandbox;

    afterEach(() => {
      environment.helloAssoSandbox = devFlag;
    });

    it('ng serve l’accepte : iframe et lien de secours', () => {
      render();
      respondOpen(SANDBOX_SHOP);
      expect(el.querySelector('iframe')?.getAttribute('src')).toBe(
        SANDBOX_SHOP.widgetUrl,
      );
      expect(fallbackLink()?.getAttribute('href')).toBe(SANDBOX_URL);
    });

    it('le build déployé le refuse : indisponible, ni iframe ni lien', () => {
      environment.helloAssoSandbox = deployedEnvironment.helloAssoSandbox;
      expect(environment.helloAssoSandbox).toBe(false);
      render();
      respondOpen(SANDBOX_SHOP);
      expect(text()).toContain(ERROR_TEXT);
      expect(el.querySelector('iframe')).toBeNull();
      expect(fallbackLink()).toBeNull();
    });

    it('le build déployé refuse un lien sandbox sous un widget de production', () => {
      environment.helloAssoSandbox = deployedEnvironment.helloAssoSandbox;
      render();
      respondOpen({ ...SHOP, url: SANDBOX_URL });
      expect(el.querySelector('iframe')).not.toBeNull();
      expect(fallbackLink()).toBeNull();
    });
  });

  describe('boutique fermée', () => {
    it('affiche le message et le contact, sans boutique ni lien ni campagne', () => {
      render();
      respond({ status: 'closed' });
      expectSingleH1();
      expect(busyZone()?.getAttribute('aria-busy')).toBe('false');
      expect(text()).toContain(CLOSED_TEXT);
      expect(text()).toContain(CONTACT_TEXT);
      const mail = el.querySelector('a[href^="mailto:"]');
      expect(mail?.getAttribute('href')).toBe('mailto:paupumas@gmail.com');
      expect(mail?.textContent?.trim()).toBe('paupumas@gmail.com');
      expect(icons()).toEqual(['store']);
      expect(el.querySelector('iframe')).toBeNull();
      expect(fallbackLink()).toBeNull();
      expect(el.querySelector('[data-testid="shop-campaign"]')).toBeNull();
    });

    it('sans e-mail du club : le message seul, sans phrase contact', () => {
      render({ ...DEFAULT_SITE_DATA, email: undefined });
      respond({ status: 'closed' });
      expect(text()).toContain(CLOSED_TEXT);
      expect(text()).not.toContain('Pour toute question');
      expect(el.querySelector('a[href^="mailto:"]')).toBeNull();
    });
  });

  describe('boutique indisponible', () => {
    it.each([503, 502, 500])(
      'réponse %i : message et contact, sans code ni nouvel essai',
      (status) => {
        render();
        fail(status);
        expectSingleH1();
        expect(text()).toContain(ERROR_TEXT);
        expect(text()).toContain(CONTACT_TEXT);
        expect(text()).not.toContain(String(status));
        expect(icons()).toEqual(['error_outline']);
        expect(el.querySelector('iframe')).toBeNull();
        expect(fallbackLink()).toBeNull();
        expect(el.querySelector('[data-testid="shop-campaign"]')).toBeNull();
        http.expectNone(URL);
      },
    );

    it('erreur réseau : même message, sans nouvel essai', () => {
      render();
      http.expectOne(URL).error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(text()).toContain(ERROR_TEXT);
      expect(text()).toContain(CONTACT_TEXT);
      expectSingleH1();
      expect(busyZone()?.getAttribute('aria-busy')).toBe('false');
      expect(icons()).toEqual(['error_outline']);
      expect(el.querySelector('iframe')).toBeNull();
      expect(fallbackLink()).toBeNull();
      expect(el.querySelector('[data-testid="shop-campaign"]')).toBeNull();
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
        expectSingleH1();
        expect(text()).toContain(ERROR_TEXT);
        expect(text()).toContain(CONTACT_TEXT);
        expect(icons()).toEqual(['error_outline']);
        expect(el.querySelector('[data-testid="shop-campaign"]')).toBeNull();
        expect(el.querySelector('app-helloasso-embed')).toBeNull();
        expect(el.querySelector('iframe')).toBeNull();
        expect(fallbackLink()).toBeNull();
      },
    );

    it('sans e-mail du club : le message seul, sans phrase contact', () => {
      render({ ...DEFAULT_SITE_DATA, email: undefined });
      fail(502);
      expect(text()).toContain(ERROR_TEXT);
      expect(text()).not.toContain('Pour toute question');
      expect(el.querySelector('a[href^="mailto:"]')).toBeNull();
    });
  });
});
