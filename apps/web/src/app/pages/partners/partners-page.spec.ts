import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { PublicDocumentDto } from '@pumas/shared-contracts';
import {
  DEFAULT_SITE_DATA,
  SITE_DATA,
  type SiteData,
} from '../../shared/site-data';
import {
  DEFAULT_PARTNER_GROUPS,
  PARTNER_GROUPS,
  type PartnerGroup,
} from './partners.data';
import { PartnersPage } from './partners-page';

const URL = '/api/public/partnership/documents';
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

  function render(
    siteData: SiteData = DEFAULT_SITE_DATA,
    groups: readonly PartnerGroup[] = DEFAULT_PARTNER_GROUPS,
  ): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SITE_DATA, useValue: siteData },
        { provide: PARTNER_GROUPS, useValue: groups },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PartnersPage);
    el = fixture.nativeElement as HTMLElement;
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
    render();
    const titles = el.querySelectorAll('h1');
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Partenaires');
    expect(text()).toContain(
      'Merci aux collectivités et aux professionnels qui soutiennent le club.',
    );
    respond([]);
  });

  describe('groupes', () => {
    it('données par défaut : deux groupes dans l’ordre, six logos cliquables', () => {
      render();
      respond([]);
      expect(headings()).toEqual([
        'Nos partenaires',
        'Les mentions spéciales',
        'Devenir partenaire',
      ]);
      const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('ul a'));
      const expected = DEFAULT_PARTNER_GROUPS.flatMap((g) => g.partners);
      expect(expected).toHaveLength(6);
      expect(links.map((a) => a.getAttribute('href'))).toEqual(
        expected.map((p) => p.url),
      );
      links.forEach((a, i) => {
        expect(a.getAttribute('target')).toBe('_blank');
        expect(a.getAttribute('rel')).toContain('noopener');
        expect(a.getAttribute('rel')).toContain('noreferrer');
        expect((a.textContent ?? '').trim()).toBe('');
        const img = a.querySelector('img');
        expect(img?.getAttribute('alt')).toBe(expected[i].name);
        expect(img?.getAttribute('src')).toMatch(/^\/brand\/partners\//);
        expect(img?.getAttribute('width')).not.toBeNull();
        expect(img?.getAttribute('height')).not.toBeNull();
      });
    });

    it('un groupe sans partenaire n’est pas rendu', () => {
      const partner = DEFAULT_PARTNER_GROUPS[0].partners[0];
      render(DEFAULT_SITE_DATA, [
        { title: 'Vide', partners: [] },
        { title: 'Plein', partners: [partner] },
      ]);
      respond([]);
      expect(text()).not.toContain('Vide');
      expect(headings()).toEqual(['Plein', 'Devenir partenaire']);
    });

    it('sans aucun groupe : titre, remerciement et encart, ni autre h2 ni image', () => {
      render(DEFAULT_SITE_DATA, []);
      respond([]);
      expect(el.querySelectorAll('h1')).toHaveLength(1);
      expect(text()).toContain('Merci aux collectivités');
      expect(headings()).toEqual(['Devenir partenaire']);
      expect(el.querySelector('img')).toBeNull();
    });
  });

  describe('encart « Devenir partenaire »', () => {
    it('avant la réponse : e-mail seul, ni lien de téléchargement ni squelette', () => {
      render();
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
      render();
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
      render();
      respond([DOSSIER, SECOND]);
      expect(downloadLinks().map((a) => a.getAttribute('href'))).toEqual([
        '/api/public/partnership/documents/Dossier%20de%20partenariat.pdf',
        '/api/public/partnership/documents/Convention.docx',
      ]);
    });

    it('liste vide : e-mail seul', () => {
      render();
      respond([]);
      expect(text()).toContain(MAIL_SENTENCE);
      expect(downloadLinks()).toHaveLength(0);
    });

    it.each([502, 0])(
      'erreur %i : e-mail seul, sans message d’erreur',
      (status) => {
        render();
        fail(status);
        expect(text()).toContain(MAIL_SENTENCE);
        expect(downloadLinks()).toHaveLength(0);
        expect(text().toLowerCase()).not.toContain('indisponible');
        expect(text().toLowerCase()).not.toContain('erreur');
        http.expectNone(URL);
      },
    );

    it('sans e-mail du club, avec un document : le dossier seul', () => {
      render({ ...DEFAULT_SITE_DATA, email: undefined });
      respond([DOSSIER]);
      expect(headings()).toContain('Devenir partenaire');
      expect(downloadLinks()).toHaveLength(1);
      expect(text()).not.toContain('Écrivez-nous');
      expect(el.querySelector('a[href^="mailto:"]')).toBeNull();
    });

    it('sans e-mail du club, liste vide : pas d’encart', () => {
      render({ ...DEFAULT_SITE_DATA, email: undefined });
      respond([]);
      expect(text()).not.toContain('Devenir partenaire');
    });

    it('sans e-mail du club, erreur : pas d’encart', () => {
      render({ ...DEFAULT_SITE_DATA, email: undefined });
      fail(502);
      expect(text()).not.toContain('Devenir partenaire');
    });
  });

  it('un seul appel à l’API par ouverture', () => {
    render();
    respond([DOSSIER]);
    http.expectNone(URL);
  });
});
