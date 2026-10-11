import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReferenceDataHome } from './reference-data-home';

describe('ReferenceDataHome (hub de navigation bureau-admin — US-002)', () => {
  it('propose des liens vers les écrans catégories, équipes et joueurs', () => {
    TestBed.configureTestingModule({
      imports: [ReferenceDataHome],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(ReferenceDataHome);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(
      compiled.querySelector('a[routerLink="/referentiel/categories"]'),
    ).toBeTruthy();
    expect(
      compiled.querySelector('a[routerLink="/referentiel/equipes"]'),
    ).toBeTruthy();
    expect(
      compiled.querySelector('a[routerLink="/referentiel/joueurs"]'),
    ).toBeTruthy();
  });
});

describe('ReferenceDataHome — en-tête de page', () => {
  it("utilise l'en-tête de page avec fil d'Ariane vers le bureau admin", () => {
    TestBed.configureTestingModule({
      imports: [ReferenceDataHome],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(ReferenceDataHome);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Référentiel');
    expect(
      [...el.querySelectorAll('nav a')].map((a) => a.getAttribute('href')),
    ).toEqual(['/bureau-admin']);
    expect(el.querySelector('.page__summary')?.textContent).toContain(
      'Structure sportive du club : catégories, équipes et joueurs.',
    );
    expect(el.querySelector('mat-card-title')).toBeNull();
    for (const href of [
      '/referentiel/categories',
      '/referentiel/equipes',
      '/referentiel/joueurs',
    ]) {
      expect(el.querySelector(`a[href="${href}"]`)).toBeTruthy();
    }
  });
});
