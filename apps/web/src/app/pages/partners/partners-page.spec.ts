import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  PublicDocumentDto,
  PublicPartnerDto,
} from '@pumas/shared-contracts';
import { partnerLogoSrc } from '../../core/api/partners-api';
import {
  DEFAULT_SITE_DATA,
  SITE_DATA,
  type SiteData,
} from '../../shared/site-data';
import { PartnersPage } from './partners-page';

const PARTNERS_URL = '/api/public/partners';
const URL = '/api/public/partnership/documents';
const PARTNERS: PublicPartnerDto[] = [
  {
    name: 'Ville de Pau',
    url: 'https://www.pau.fr/accueil',
    group: 'partners',
    logoFileName: 'ville-de-pau.png',
  },
  {
    name: 'Département des Pyrénées-Atlantiques',
    url: 'https://www.le64.fr/',
    group: 'partners',
    logoFileName: 'departement-64.svg',
  },
  {
    name: 'Office municipal des sports de Pau',
    url: 'https://omspau.jimdofree.com/',
    group: 'partners',
    logoFileName: 'oms-pau.jpg',
  },
  {
    name: 'Pharmacie Lafayette',
    url: 'https://www.pharmacielafayette.com/enseigne/pharmacies/pau',
    group: 'special',
    logoFileName: 'pharmacie-lafayette.png',
  },
  {
    name: 'Totem',
    url: 'https://www.totem-vision.com',
    group: 'special',
    logoFileName: 'totem.png',
  },
  {
    name: 'Lisa Richard, ostéopathe',
    url: 'https://www.doctolib.fr/osteopathe/gan/lisa-richard-gan',
    group: 'special',
    logoFileName: 'lisa-richard-osteopathe.png',
  },
];
const DOSSIER: PublicDocumentDto = {
  fileName: 'Dossier de partenariat.pdf',
  label: 'Dossier de partenariat',
  extension: 'pdf',
  sizeBytes: 1_200_000,
};
const SECOND: PublicDocumentDto = {
  fileName: 'Convention.docx',
  label: 'Convention',
  extension: 'docx',
  sizeBytes: 50_000,
};
const MAIL_SENTENCE =
  'Vous souhaitez soutenir le club ? Écrivez-nous à paupumas@gmail.com.';

describe('PartnersPage', () => {
  let fixture: ComponentFixture<PartnersPage>;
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
    fixture = TestBed.createComponent(PartnersPage);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  /** Opens the page with the partners list already received. */
  function renderLoaded(
    siteData: SiteData = DEFAULT_SITE_DATA,
    partners: PublicPartnerDto[] = PARTNERS,
  ): void {
    render(siteData);
    respondPartners(partners);
  }

  function respondPartners(partners: PublicPartnerDto[]): void {
    http.expectOne(PARTNERS_URL).flush({ partners });
    fixture.detectChanges();
  }

  function failPartners(status: number): void {
    const req = http.expectOne(PARTNERS_URL);
    if (status === 0) {
      req.error(new ProgressEvent('error'));
    } else {
      req.flush(
        { error: { code: 'X', message: 'x' } },
        { status, statusText: 'x' },
      );
    }
    fixture.detectChanges();
  }

  function respond(documents: PublicDocumentDto[]): void {
    http.expectOne(URL).flush({ documents });
    fixture.detectChanges();
  }

  function fail(status: number): void {
    const req = http.expectOne(URL);
    if (status === 0) {
      req.error(new ProgressEvent('error'));
    } else {
      req.flush(
        { error: { code: 'X', message: 'x' } },
        { status, statusText: 'x' },
      );
    }
    fixture.detectChanges();
  }

  function text(): string {
    return (el.textContent ?? '').replace(/\s+/g, ' ');
  }

  function downloadLinks(): HTMLAnchorElement[] {
    return Array.from(
      el.querySelectorAll<HTMLAnchorElement>(`a[href^="${URL}/"]`),
    );
  }

  function headings(): string[] {
    return Array.from(el.querySelectorAll('h2')).map(
      (h) => h.textContent?.trim() ?? '',
    );
  }

  afterEach(() => {
    http.verify();
  });

  it('un seul h1 « Partenaires » et le remerciement', () => {
    renderLoaded();
    const titles = el.querySelectorAll('h1');
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Partenaires');
    expect(text()).toContain(
      'Merci aux collectivités et aux professionnels qui soutiennent le club.',
    );
    respond([]);
  });

  describe('liste des partenaires', () => {
    it('chargement : titre, remerciement et encart déjà là, squelette occupé, aucun titre de groupe', () => {
      render();
      expect(el.querySelectorAll('h1')).toHaveLength(1);
      expect(text()).toContain('Merci aux collectivités');
      expect(headings()).toEqual(['Devenir partenaire']);
      expect(el.querySelector('section[aria-busy="true"]')).not.toBeNull();
      expect(el.querySelectorAll('.partners__skeleton')).toHaveLength(3);
      expect(el.querySelector('img')).toBeNull();
      const join = el.querySelector('.partners__join');
      expect(join).not.toBeNull();
      expect(join?.textContent).toContain(MAIL_SENTENCE);
      expect(
        join?.querySelector('a[href="mailto:paupumas@gmail.com"]'),
      ).not.toBeNull();
      expect(join?.querySelector('[class*="skeleton"]')).toBeNull();
      expect(
        join?.querySelector('[aria-hidden="true"]:not(mat-icon)'),
      ).toBeNull();
      respondPartners(PARTNERS);
      respond([]);
      expect(el.querySelector('[aria-busy="true"]')).toBeNull();
    });

    it('liste reçue : deux groupes dans l’ordre, six logos cliquables', () => {
      renderLoaded();
      respond([]);
      expect(headings()).toEqual([
        'Nos partenaires',
        'Les mentions spéciales',
        'Devenir partenaire',
      ]);
      const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('ul a'));
      expect(links.map((a) => a.getAttribute('href'))).toEqual(
        PARTNERS.map((p) => p.url),
      );
      links.forEach((a, i) => {
        expect(a.getAttribute('target')).toBe('_blank');
        expect(a.getAttribute('rel')).toBe('noopener noreferrer');
        expect((a.textContent ?? '').trim()).toBe('');
        const img = a.querySelector('img');
        expect(img?.getAttribute('alt')).toBe(PARTNERS[i].name);
        expect(img?.getAttribute('src')).toBe(
          partnerLogoSrc(PARTNERS[i].logoFileName),
        );
        expect(img?.getAttribute('loading')).toBe('lazy');
        expect(img?.hasAttribute('width')).toBe(false);
        expect(img?.hasAttribute('height')).toBe(false);
      });
    });

    it('un groupe sans partenaire n’est pas rendu', () => {
      renderLoaded(
        DEFAULT_SITE_DATA,
        PARTNERS.filter((p) => p.group === 'special'),
      );
      respond([]);
      expect(headings()).toEqual([
        'Les mentions spéciales',
        'Devenir partenaire',
      ]);
      expect(text()).not.toContain('Nos partenaires');
    });

    it('liste vide : aucun titre de groupe, ni image, ni message', () => {
      renderLoaded(DEFAULT_SITE_DATA, []);
      respond([]);
      expect(headings()).toEqual(['Devenir partenaire']);
      expect(el.querySelector('img')).toBeNull();
      expect(el.querySelector('[aria-busy="true"]')).toBeNull();
      expect(text().toLowerCase()).not.toContain('indisponible');
    });

    it.each([502, 0])(
      'erreur %i : message d’indisponibilité, encart toujours là',
      (status) => {
        render();
        failPartners(status);
        respond([DOSSIER]);
        expect(text()).toContain(
          'Les partenaires sont indisponibles pour le moment.',
        );
        expect(el.querySelector('img')).toBeNull();
        expect(el.querySelector('[aria-busy="true"]')).toBeNull();
        expect(headings()).toEqual(['Devenir partenaire']);
        expect(text()).toContain(MAIL_SENTENCE);
        expect(downloadLinks()).toHaveLength(1);
      },
    );
  });

  describe('encart « Devenir partenaire »', () => {
    it('avant la réponse : e-mail seul, ni lien de téléchargement ni squelette', () => {
      renderLoaded();
      expect(headings()).toContain('Devenir partenaire');
      expect(text()).toContain(MAIL_SENTENCE);
      expect(
        el.querySelector('a[href="mailto:paupumas@gmail.com"]'),
      ).not.toBeNull();
      expect(downloadLinks()).toHaveLength(0);
      expect(el.querySelector('[aria-hidden="true"]:not(mat-icon)')).toBeNull();
      expect(el.querySelector('[class*="skeleton"]')).toBeNull();
      respond([]);
    });

    it('un document : lien de téléchargement avec libellé et taille', () => {
      renderLoaded();
      respond([DOSSIER]);
      const links = downloadLinks();
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe(
        '/api/public/partnership/documents/Dossier%20de%20partenariat.pdf',
      );
      expect(links[0].textContent).toContain('Dossier de partenariat');
      expect(links[0].textContent).toContain('PDF · 1,2 Mo');
    });

    it('deux documents : deux liens dans l’ordre reçu', () => {
      renderLoaded();
      respond([DOSSIER, SECOND]);
      expect(downloadLinks().map((a) => a.getAttribute('href'))).toEqual([
        '/api/public/partnership/documents/Dossier%20de%20partenariat.pdf',
        '/api/public/partnership/documents/Convention.docx',
      ]);
    });

    it('liste vide : e-mail seul', () => {
      renderLoaded();
      respond([]);
      expect(text()).toContain(MAIL_SENTENCE);
      expect(downloadLinks()).toHaveLength(0);
    });

    it.each([502, 0])(
      'erreur %i : e-mail seul, sans message d’erreur',
      (status) => {
        renderLoaded();
        fail(status);
        expect(text()).toContain(MAIL_SENTENCE);
        expect(downloadLinks()).toHaveLength(0);
        expect(text().toLowerCase()).not.toContain('indisponible');
        expect(text().toLowerCase()).not.toContain('erreur');
        http.expectNone(URL);
      },
    );

    it('sans e-mail du club, avec un document : le dossier seul', () => {
      renderLoaded({ ...DEFAULT_SITE_DATA, email: undefined });
      respond([DOSSIER]);
      expect(headings()).toContain('Devenir partenaire');
      expect(downloadLinks()).toHaveLength(1);
      expect(text()).not.toContain('Écrivez-nous');
      expect(el.querySelector('a[href^="mailto:"]')).toBeNull();
    });

    it('sans e-mail du club, liste vide : pas d’encart', () => {
      renderLoaded({ ...DEFAULT_SITE_DATA, email: undefined });
      respond([]);
      expect(text()).not.toContain('Devenir partenaire');
    });

    it('sans e-mail du club, erreur : pas d’encart', () => {
      renderLoaded({ ...DEFAULT_SITE_DATA, email: undefined });
      fail(502);
      expect(text()).not.toContain('Devenir partenaire');
    });
  });

  it('une seule requête par endpoint et par ouverture', () => {
    renderLoaded();
    respond([DOSSIER]);
    http.expectNone(PARTNERS_URL);
    http.expectNone(URL);
  });
});
