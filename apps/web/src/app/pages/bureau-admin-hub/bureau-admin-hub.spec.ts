import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BureauAdminHub } from './bureau-admin-hub';

describe('BureauAdminHub', () => {
  it('propose Référentiel et Comptes', () => {
    TestBed.configureTestingModule({
      imports: [BureauAdminHub],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/referentiel"]')).toBeTruthy();
    expect(el.querySelector('a[href="/comptes"]')).toBeTruthy();
  });

  it("utilise l'en-tête de page", () => {
    TestBed.configureTestingModule({
      imports: [BureauAdminHub],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    const titles = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1',
    );
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Administration du club');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__kicker')
        ?.textContent?.trim(),
    ).toBe('Espace bureau');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.page__summary')
        ?.textContent,
    ).toContain(
      'Gestion du référentiel sportif et des comptes de la plateforme.',
    );
  });
});
