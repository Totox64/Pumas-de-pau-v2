import { Location } from '@angular/common';
import { SpyLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NotFound } from './not-found';

describe('Page introuvable', () => {
  function render(path = '/billetterie?x=1'): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Location, useClass: SpyLocation },
      ],
    });
    const location = TestBed.inject(Location) as SpyLocation;
    location.setInitialPath(path);
    const fixture = TestBed.createComponent(NotFound);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche 404, le sur-titre Erreur 404 et le h1 Page introuvable', () => {
    const el = render();
    expect(
      el.querySelector('span[aria-hidden="true"]')?.textContent?.trim(),
    ).toBe('404');
    expect(el.querySelector('.kicker')?.textContent?.trim()).toBe('Erreur 404');
    expect(el.querySelector('h1')?.textContent?.trim()).toBe(
      'Page introuvable',
    );
  });

  it('cite l’adresse demandée, query comprise', () => {
    const el = render('/billetterie?x=1');
    expect(el.querySelector('code')?.textContent).toBe('/billetterie?x=1');
  });

  it('propose un bouton Retour à l’accueil vers /', () => {
    const el = render();
    const link = el.querySelector('a.mat-mdc-unelevated-button');
    expect(link?.getAttribute('href')).toBe('/');
    expect(link?.textContent).toContain('Retour à l’accueil');
  });
});
