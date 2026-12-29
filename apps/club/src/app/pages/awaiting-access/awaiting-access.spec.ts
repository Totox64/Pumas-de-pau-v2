import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AwaitingAccess } from './awaiting-access';

function render(firstName: string): HTMLElement {
  TestBed.configureTestingModule({
    imports: [AwaitingAccess],
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: { currentUser: () => ({ firstName }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(AwaitingAccess);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('AwaitingAccess', () => {
  it('affiche le bandeau « attend ses accès » avec un lien vers le profil', () => {
    const element = render('Lucas');
    const text = element.textContent ?? '';
    expect(text).toContain('Votre compte attend ses accès');
    expect(text).toContain(
      'Le bureau est informé de votre inscription et doit vous attribuer un rôle.',
    );
    const banner = element.querySelector('.awaiting-access__banner');
    expect(banner?.getAttribute('role')).toBe('status');
    const link = banner?.querySelector<HTMLAnchorElement>('a');
    expect(link?.textContent?.trim()).toBe('votre profil');
    expect(link?.getAttribute('href')).toBe('/profil');
  });

  it("utilise l'en-tête de page « Bonjour <prénom> », sur-titre « Bienvenue »", () => {
    const element = render('Jean');
    const titles = element.querySelectorAll('h1');
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Bonjour Jean');
    expect(element.querySelector('.page__kicker')?.textContent?.trim()).toBe(
      'Bienvenue',
    );
  });

  it('fournit une feuille de style que jsdom analyse', () => {
    render('Lucas');
    const style = Array.from(document.querySelectorAll('style')).find(
      (element) => element.textContent?.includes('.awaiting-access__banner'),
    );
    expect(style).toBeDefined();
    expect(style?.sheet).not.toBeNull();
  });
});
