import { TestBed } from '@angular/core/testing';
import { LOCAL_CLUB_URL, HOSTNAME } from '../../club-url';
import { Home } from './home';

describe('Home — coquille de la vitrine', () => {
  function render(hostname?: string): HTMLElement {
    if (hostname) {
      TestBed.configureTestingModule({
        providers: [{ provide: HOSTNAME, useValue: hostname }],
      });
    }
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche le titre Pumas de Pau et le logo du club', () => {
    const el = render();
    expect(el.querySelector('h1')?.textContent).toContain('Pumas de Pau');
    const logo = el.querySelector<HTMLImageElement>(
      'img[src="/theme/logo/pumas-lockup-light.svg"]',
    );
    expect(logo).not.toBeNull();
    expect(logo?.getAttribute('alt')).toBeTruthy();
  });

  it('annonce le site en construction', () => {
    expect(render().textContent).toContain('en construction');
  });

  function clubLink(el: HTMLElement): HTMLAnchorElement {
    const link = el.querySelector<HTMLAnchorElement>(
      'a.mat-mdc-unelevated-button',
    );
    expect(link).not.toBeNull();
    return link as HTMLAnchorElement;
  }

  it('le bouton Espace club pointe vers l’hôte club dérivé de la vitrine', () => {
    const link = clubLink(render('dev.pumasdepau.totoshomelab.com'));
    expect(link.getAttribute('href')).toBe(
      'https://dev.club.pumasdepau.totoshomelab.com',
    );
    expect(link.textContent).toContain('Espace club');
  });

  it('par défaut (jsdom localhost), le bouton pointe vers le serveur de dev du club', () => {
    expect(clubLink(render()).getAttribute('href')).toBe(LOCAL_CLUB_URL);
  });
});
