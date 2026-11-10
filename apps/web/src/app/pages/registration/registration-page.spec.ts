import { TestBed } from '@angular/core/testing';
import { RegistrationPage } from './registration-page';

describe('Page Inscription', () => {
  function render(): HTMLElement {
    const fixture = TestBed.createComponent(RegistrationPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('rend un h1 Inscription', () => {
    expect(render().querySelector('h1')?.textContent?.trim()).toBe(
      'Inscription',
    );
  });

  it('rend les trois sections du club dans l’ordre', () => {
    const titles = Array.from(render().querySelectorAll('h2')).map((h) =>
      h.textContent?.trim(),
    );
    expect(titles).toEqual([
      'Avant de vous inscrire',
      'Après le paiement',
      'Une question ?',
    ]);
  });

  it('propose un lien mailto vers le club', () => {
    expect(
      render().querySelector('a[href="mailto:paupumas@gmail.com"]'),
    ).not.toBeNull();
  });
});
