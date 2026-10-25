import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccessDenied } from './access-denied';

describe('AccessDenied (page — rôles indépendants)', () => {
  it('affiche un message indiquant que l’accès est refusé', () => {
    TestBed.configureTestingModule({
      imports: [AccessDenied],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(AccessDenied);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Accès refusé');
    expect(compiled.textContent).toContain("un rôle que vous n'avez pas");
  });

  it("utilise l'en-tête de page", () => {
    TestBed.configureTestingModule({
      imports: [AccessDenied],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(AccessDenied);
    fixture.detectChanges();
    const titles = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1',
    );
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe(
      "Cette page demande un rôle que vous n'avez pas",
    );
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__kicker')
        ?.textContent?.trim(),
    ).toBe('Accès refusé');
  });
});
