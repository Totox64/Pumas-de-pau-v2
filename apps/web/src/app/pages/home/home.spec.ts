import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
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
      'Club de baseball et softball · Pau – Bizanos',
    );
  });

  it('sans disciplines, la ligne d’identité est absente', () => {
    const el = render({ disciplines: undefined });
    expect(el.querySelector('.hero__line')).toBeNull();
  });

  it('n’affiche aucun slogan : le texte de la page hors sections se limite au nom, à la ligne d’identité et aux titres de section', () => {
    const el = render();
    const text = el.textContent ?? '';
    expect(text).not.toContain('en construction');
    expect(text).not.toContain('Site en construction');
    expect(
      el.querySelector('.hero')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('Club de baseball et softball · Pau – Bizanos');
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
    const mail = visit?.querySelector<HTMLAnchorElement>('.visit__mail');
    expect(mail?.getAttribute('href')).toBe(
      `mailto:${DEFAULT_SITE_DATA.email}`,
    );
    expect(mail?.textContent).toContain(DEFAULT_SITE_DATA.email);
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
