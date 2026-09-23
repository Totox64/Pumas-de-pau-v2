import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReferentielHome } from './referentiel-home';

describe('ReferentielHome (hub de navigation bureau-admin — US-002)', () => {
  it('propose des liens vers les écrans catégories, équipes et joueurs', () => {
    TestBed.configureTestingModule({
      imports: [ReferentielHome],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(ReferentielHome);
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
