import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Home } from './home';

describe('Home', () => {
  it('affiche un texte de bienvenue par défaut (non connecté)', () => {
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            roles: () => [],
            currentUser: () => null,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Bienvenue');
  });

  it('affiche le bandeau « attend ses accès » pour un connecté sans rôle', () => {
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => true,
            roles: () => [],
            currentUser: () => ({
              id: 'u',
              email: 'l@x.fr',
              firstName: 'Lucas',
              lastName: 'Etchegaray',
              birthDate: '2011-11-28',
              roles: [],
              diplomas: [],
              createdAt: '',
            }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Bonjour Lucas');
    expect(text).toContain('Votre compte attend ses accès');
    expect(text).toContain(
      'Le bureau est informé de votre inscription et doit vous attribuer un rôle.',
    );
    const link = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLAnchorElement>('.home__banner a');
    expect(link?.textContent?.trim()).toBe('votre profil');
    expect(link?.getAttribute('href')).toBe('/profil');
  });

  it("utilise l'en-tête de page pour un connecté sans rôle", () => {
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => true,
            roles: () => [],
            currentUser: () => ({ firstName: 'Jean' }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    const titles = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1',
    );
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Bonjour Jean');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__kicker')
        ?.textContent?.trim(),
    ).toBe('Bienvenue');
  });

  it("utilise l'en-tête de page « Accueil » par défaut", () => {
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => false,
            roles: () => [],
            currentUser: () => null,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    const titles = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1',
    );
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Accueil');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__kicker')
        ?.textContent?.trim(),
    ).toBe('Pumas de Pau');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.page__summary')
        ?.textContent,
    ).toContain("Bienvenue sur l'application des Pumas de Pau.");
  });
});
