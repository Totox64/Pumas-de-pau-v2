import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideBrandIcons } from '../../shared/brand-icons';
import { DEFAULT_SITE_DATA, SITE_DATA, SiteData } from '../../shared/site-data';
import { SiteFooter } from './site-footer';

describe('SiteFooter', () => {
  function render(data: Partial<SiteData> = {}): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideBrandIcons(),
        { provide: SITE_DATA, useValue: { ...DEFAULT_SITE_DATA, ...data } },
      ],
    });
    const fixture = TestBed.createComponent(SiteFooter);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche le blason, le nom du club et le copyright de l’année courante', () => {
    const el = render();
    // Decorative blazon: the club name is written right next to it.
    expect(el.querySelector('.footer__brand img')?.getAttribute('alt')).toBe(
      '',
    );
    expect(el.querySelector('.footer__name')?.textContent).toBe('Pumas de Pau');
    expect(el.textContent).toContain(
      `© ${new Date().getFullYear()} Pumas de Pau`,
    );
  });

  it('lie Mentions légales et Confidentialité', () => {
    const el = render();
    const nav = el.querySelector('nav[aria-label="Informations légales"]');
    expect(nav?.querySelector('a[href="/mentions-legales"]')).toBeTruthy();
    expect(nav?.querySelector('a[href="/confidentialite"]')).toBeTruthy();
  });

  it('affiche par défaut l’adresse, l’e-mail et les réseaux du club', () => {
    const el = render();
    expect(el.textContent).toContain(
      '17 Av. du Corps Franc Pommiès, 64320 Bizanos',
    );
    expect(
      el.querySelector('a[href="mailto:paupumas@gmail.com"]'),
    ).toBeTruthy();
    expect(
      el.querySelector(
        'a[href="https://www.facebook.com/paupumasbaseballsoftball"]',
      ),
    ).toBeTruthy();
    expect(
      el.querySelector('a[href="https://www.instagram.com/pumasdepau"]'),
    ).toBeTruthy();
    expect(el.textContent).toContain('Suivre le club');
  });

  it('rend adresse et e-mail quand ils sont connus', () => {
    const el = render({ address: '1 rue X', email: 'contact@x.fr' });
    expect(el.textContent).toContain('place');
    expect(el.textContent).toContain('1 rue X');
    expect(el.querySelector('a[href="mailto:contact@x.fr"]')).toBeTruthy();
  });

  it('masque adresse, e-mail et réseaux inconnus sans titre orphelin', () => {
    const el = render({
      address: undefined,
      email: undefined,
      facebookUrl: undefined,
      instagramUrl: undefined,
    });
    const text = el.textContent ?? '';
    expect(text).not.toContain('Suivre le club');
    expect(text).not.toContain('undefined');
    expect(el.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(el.innerHTML).not.toContain('mailto:undefined');
  });

  it('les liens externes s’ouvrent dans un nouvel onglet avec noopener', () => {
    const el = render({
      facebookUrl: 'https://facebook.com/pumas',
      instagramUrl: 'https://instagram.com/pumas',
    });
    const links = el.querySelectorAll('a[href^="http"]');
    expect(links.length).toBeGreaterThanOrEqual(4);
    links.forEach((a) => {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
      expect(a.getAttribute('rel')).toContain('noreferrer');
    });
  });

  it('ne rend aucun bloc partenaires', () => {
    const el = render();
    expect(el.textContent).not.toContain('Partenaires');
    expect(el.querySelector('.footer__partners')).toBeNull();
    expect(
      el.querySelectorAll('.footer__federations .footer__tile'),
    ).toHaveLength(2);
  });

  it('réseaux : icône de marque svgIcon et libellé', () => {
    const el = render({
      facebookUrl: 'https://facebook.com/pumas',
      instagramUrl: 'https://instagram.com/pumas',
    });
    expect(el.querySelector('mat-icon[svgicon="facebook"] svg')).toBeTruthy();
    expect(el.querySelector('mat-icon[svgicon="instagram"] svg')).toBeTruthy();
    expect(el.textContent).toContain('Suivre le club');
    expect(el.textContent).toContain('Facebook');
    expect(el.textContent).toContain('Instagram');
  });

  it('fédération et ligue : logo si fourni, sigle sinon', () => {
    const el = render({
      federations: [
        {
          name: 'Fédération française de baseball et softball',
          shortName: 'FFBS',
          url: 'https://ffbs.fr',
          logo: '/brand/ffbs.png',
        },
        {
          name: 'Ligue Nouvelle-Aquitaine de baseball',
          shortName: 'LNA',
          url: 'http://lna-baseball.com',
        },
      ],
    });
    expect(
      el.querySelector('img[src="/brand/ffbs.png"][alt="FFBS"]'),
    ).toBeTruthy();
    expect(el.textContent).toContain('LNA');
  });
});
