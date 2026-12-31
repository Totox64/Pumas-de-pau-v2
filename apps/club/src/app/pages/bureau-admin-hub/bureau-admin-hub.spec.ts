import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BureauAdminHub } from './bureau-admin-hub';

describe('BureauAdminHub', () => {
  it('propose le Référentiel, l’Inscription et les Partenaires, les Notes de frais, sans doublon du lien Comptes du menu', () => {
    TestBed.configureTestingModule({
      imports: [BureauAdminHub],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/bureau-admin/kanban"]')).toBeTruthy();
    expect(el.querySelector('a[href="/referentiel"]')).toBeTruthy();
    expect(
      el.querySelector('a[href="/bureau-admin/inscription"]'),
    ).toBeTruthy();
    expect(
      el.querySelector('a[href="/bureau-admin/partenaires"]'),
    ).toBeTruthy();
    expect(
      el.querySelector('a[href="/bureau-admin/notes-de-frais"]'),
    ).toBeTruthy();
    expect(el.querySelector('a[href="/comptes"]')).toBeNull();
  });

  it('ne décrit pas les cartes (DF-027)', () => {
    TestBed.configureTestingModule({
      imports: [BureauAdminHub],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    const texts = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '.nav-card__text',
      ),
    ];
    expect(texts).toHaveLength(5);
    for (const text of texts) expect(text.childElementCount).toBe(0);
    expect(texts.map((t) => t.textContent)).toEqual(['', '', '', '', '']);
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
    ).toBe('');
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
        cta: card
          .querySelector('.nav-card__cta')
          ?.textContent?.replace('arrow_forward', '')
          .trim(),
      })),
    ).toEqual([
      {
        href: '/bureau-admin/kanban',
        kicker: 'Organisation',
        title: 'Kanban',
        cta: 'Ouvrir le Kanban',
      },
      {
        href: '/referentiel',
        kicker: 'Référentiel',
        title: 'Catégories et équipes',
        cta: 'Ouvrir le référentiel',
      },
      {
        href: '/bureau-admin/inscription',
        kicker: 'Vitrine',
        title: 'Inscription',
        cta: 'Gérer les documents',
      },
      {
        href: '/bureau-admin/partenaires',
        kicker: 'Vitrine',
        title: 'Partenaires',
        cta: 'Gérer les partenaires',
      },
      {
        href: '/bureau-admin/notes-de-frais',
        kicker: 'Trésorerie',
        title: 'Notes de frais',
        cta: 'Gérer les notes',
      },
    ]);
  });
});
