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
      compiled.querySelector('a[href="/referentiel/categories"]'),
    ).toBeTruthy();
    expect(
      compiled.querySelector('a[href="/referentiel/equipes"]'),
    ).toBeTruthy();
    expect(
      compiled.querySelector('a[href="/referentiel/joueurs"]'),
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

describe('ReferenceDataHome — cartes de navigation', () => {
  it('présente chaque écran comme une carte cliquable (sur-titre, titre, description, appel à l’action)', () => {
    TestBed.configureTestingModule({
      imports: [ReferenceDataHome],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(ReferenceDataHome);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mat-list')).toBeNull();
    const cards = [...el.querySelectorAll<HTMLElement>('.nav-card')];
    expect(
      cards.map((card) => ({
        href: card.querySelector('a')?.getAttribute('href'),
        title: card.querySelector('.nav-card__title')?.textContent?.trim(),
        text: card.querySelector('.nav-card__text')?.textContent?.trim(),
        cta: card
          .querySelector('.nav-card__cta')
          ?.textContent?.replace('arrow_forward', '')
          .trim(),
      })),
    ).toEqual([
      {
        href: '/referentiel/categories',
        title: 'Catégories',
        text: "Tranches d'âge et niveaux du club.",
        cta: 'Gérer les catégories',
      },
      {
        href: '/referentiel/equipes',
        title: 'Équipes',
        text: 'Équipes par catégorie, officiels par défaut, effectif.',
        cta: 'Gérer les équipes',
      },
      {
        href: '/referentiel/joueurs',
        title: 'Joueurs',
        text: 'Fiches des joueurs licenciés et rattachement aux équipes.',
        cta: 'Gérer les joueurs',
      },
    ]);
  });
});
