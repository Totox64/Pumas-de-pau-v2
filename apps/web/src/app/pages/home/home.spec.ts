import { TestBed } from '@angular/core/testing';
import { Home } from './home';

describe('Home — accueil « en construction » dans le cadre', () => {
  function render(): HTMLElement {
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche le sur-titre, le titre Pumas de Pau et le lockup clair', () => {
    const el = render();
    expect(el.querySelector('.kicker')?.textContent).toContain(
      'Site en construction',
    );
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Pumas de Pau');
    const logo = el.querySelector<HTMLImageElement>(
      'img[src="/theme/logo/pumas-lockup-light.svg"]',
    );
    expect(logo?.getAttribute('alt')).toBe('Logo des Pumas de Pau');
  });

  it('annonce le site en construction', () => {
    expect(render().textContent).toContain(
      'Le nouveau site du club est en construction.',
    );
  });

  it('ne porte plus ni <main> ni bouton Espace club (ils appartiennent au cadre)', () => {
    const el = render();
    expect(el.querySelector('main')).toBeNull();
    expect(el.textContent).not.toContain('Espace club');
  });
});
