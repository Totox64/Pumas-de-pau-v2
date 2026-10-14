import { TestBed } from '@angular/core/testing';
import { CoachSpace } from './coach-space';

describe('CoachSpace (page protégée rôle coach — US-001)', () => {
  it('affiche le contenu réservé à l’espace coach', () => {
    TestBed.configureTestingModule({ imports: [CoachSpace] });
    const fixture = TestBed.createComponent(CoachSpace);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('coach');
  });

  it("utilise l'en-tête de page", () => {
    TestBed.configureTestingModule({ imports: [CoachSpace] });
    const fixture = TestBed.createComponent(CoachSpace);
    fixture.detectChanges();
    const titles = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1',
    );
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Mon équipe');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__kicker')
        ?.textContent?.trim(),
    ).toBe('Espace coach');
  });

  it('affiche un résumé destiné à l’utilisateur', () => {
    TestBed.configureTestingModule({ imports: [CoachSpace] });
    const fixture = TestBed.createComponent(CoachSpace);
    fixture.detectChanges();
    const summary = (fixture.nativeElement as HTMLElement).querySelector(
      '.page__summary',
    );
    expect(summary?.textContent?.trim()).toBe(
      'Vos équipes et leurs effectifs seront regroupés ici.',
    );
  });
});
