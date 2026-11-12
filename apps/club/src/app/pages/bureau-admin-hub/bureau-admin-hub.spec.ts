import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BureauAdminHub } from './bureau-admin-hub';

describe('BureauAdminHub', () => {
  it('propose le Référentiel, sans doublon du lien Comptes du menu', () => {
    TestBed.configureTestingModule({
      imports: [BureauAdminHub],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/referentiel"]')).toBeTruthy();
    expect(el.querySelector('a[href="/comptes"]')).toBeNull();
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
    ).toContain('Gestion du référentiel sportif du club.');
  });

  it('présente chaque destination comme une carte cliquable avec titre et appel à l’action', () => {
    TestBed.configureTestingModule({
      imports: [BureauAdminHub],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    const cards = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '.nav-card',
      ),
    ];
    expect(
      cards.map((card) => ({
        href: card.querySelector('a')?.getAttribute('href'),
        kicker: card.querySelector('.nav-card__kicker')?.textContent?.trim(),
        title: card.querySelector('.nav-card__title')?.textContent?.trim(),
        cta: card.querySelector('.nav-card__cta')?.textContent?.trim(),
      })),
    ).toEqual([
      {
        href: '/referentiel',
        kicker: 'Référentiel',
        title: 'Équipes, catégories, joueurs',
        cta: 'Ouvrir le référentiel →',
      },
    ]);
  });
});
