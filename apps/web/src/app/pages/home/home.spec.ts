import { TestBed } from '@angular/core/testing';
import { clubUrlFor } from '../../club-url';
import { Home } from './home';

describe('Home — coquille de la vitrine', () => {
  function render(): HTMLElement {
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

  it('le bouton Espace club pointe vers clubUrlFor(location.hostname)', () => {
    const link = render().querySelector<HTMLAnchorElement>(
      'a.mat-mdc-unelevated-button',
    );
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toBe(
      clubUrlFor(window.location.hostname),
    );
    expect(link?.textContent).toContain('Espace club');
  });
});
