import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import type { UserDto } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { Register } from './register';

const NEW_USER: UserDto = {
  id: 'u2',
  email: 'joueur@pumas.fr',
  firstName: 'Julien',
  lastName: 'Aguirre',
  birthDate: '1998-03-14',
  roles: [],
  diplomas: [],
  parentOfPlayer: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function setup(authOverrides: Partial<AuthService> = {}) {
  const fakeAuth = {
    register: vi.fn().mockReturnValue(of(NEW_USER)),
    ...authOverrides,
  } as unknown as AuthService;

  TestBed.configureTestingModule({
    imports: [Register],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: AuthService, useValue: fakeAuth },
    ],
  });

  const fixture = TestBed.createComponent(Register);
  fixture.detectChanges();
  return { fixture, fakeAuth };
}

/** Fills in the form fields through the DOM (`input` + native event). */
function fillForm(
  compiled: HTMLElement,
  values: {
    firstName: string;
    lastName: string;
    birthDate: string;
    email: string;
    password: string;
  },
): void {
  const setValue = (selector: string, value: string): void => {
    const input = compiled.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  setValue('input[autocomplete="given-name"]', values.firstName);
  setValue('input[autocomplete="family-name"]', values.lastName);
  setValue('input[autocomplete="bday"]', values.birthDate);
  setValue('input[type="email"]', values.email);
  setValue('input[type="password"]', values.password);
}

function submit(compiled: HTMLElement): void {
  (compiled.querySelector('form') as HTMLFormElement).dispatchEvent(
    new Event('submit'),
  );
}

describe('Register (écran inscription — identité obligatoire, compte sans rôle)', () => {
  it('cadre la page en largeur slim', () => {
    const { fixture } = setup();
    const host = (fixture.nativeElement as HTMLElement).querySelector(
      'app-page',
    );
    expect(host?.classList.contains('page--slim')).toBe(true);
  });

  it('affiche un formulaire avec les champs identité et connexion', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(
      compiled.querySelector('input[autocomplete="given-name"]'),
    ).toBeTruthy();
    expect(
      compiled.querySelector('input[autocomplete="family-name"]'),
    ).toBeTruthy();
    expect(compiled.querySelector('input[type="date"]')).toBeTruthy();
    expect(compiled.querySelector('input[type="email"]')).toBeTruthy();
    expect(compiled.querySelector('input[type="password"]')).toBeTruthy();
    expect(compiled.querySelector('button[type="submit"]')).toBeTruthy();
  });

  it('chaque champ mot de passe a son œil', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;
    const eyes = compiled.querySelectorAll('[data-testid="toggle-password"]');

    expect(eyes).toHaveLength(1);
    expect(eyes[0].getAttribute('aria-label')).toBe('Afficher le mot de passe');
  });

  it('ne soumet pas et affiche les erreurs de validation si le formulaire est vide', () => {
    const { fixture, fakeAuth } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    submit(compiled);
    fixture.detectChanges();

    expect(fakeAuth.register).not.toHaveBeenCalled();
    expect(compiled.textContent).toContain('requis');
    expect(compiled.textContent).toContain('obligatoire');
  });

  it('affiche une erreur si le mot de passe fait moins de 8 caractères', () => {
    const { fixture, fakeAuth } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    fillForm(compiled, {
      firstName: 'Julien',
      lastName: 'Aguirre',
      birthDate: '1998-03-14',
      email: 'joueur@pumas.fr',
      password: 'court1',
    });
    fixture.detectChanges();
    submit(compiled);
    fixture.detectChanges();

    expect(fakeAuth.register).not.toHaveBeenCalled();
    expect(compiled.textContent).toContain('8 caractères');
  });

  it('envoie identité + identifiants et annonce que le bureau est informé', () => {
    const { fixture, fakeAuth } = setup();
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c['form'].setValue({
      firstName: 'Julien',
      lastName: 'Aguirre',
      birthDate: '1998-03-14',
      email: 'j@x.fr',
      password: 'password123',
    });
    c['submit']();
    fixture.detectChanges();

    expect(fakeAuth.register).toHaveBeenCalledWith({
      email: 'j@x.fr',
      password: 'password123',
      firstName: 'Julien',
      lastName: 'Aguirre',
      birthDate: '1998-03-14',
    });
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain(
      'Inscription réussie ! Le bureau est informé de votre inscription et vous attribuera vos accès. Vous pouvez vous connecter.',
    );
    expect(compiled.querySelector('a[routerLink="/login"]')).toBeTruthy();
  });

  it('refuse une date de naissance future (validation UX alignée sur le back)', () => {
    const { fixture } = setup();
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c['form'].controls.birthDate.setValue('2999-01-01');
    expect(c['form'].controls.birthDate.hasError('birthDate')).toBe(true);
  });

  it('affiche un message dédié quand l’email est déjà utilisé (409)', () => {
    const { fixture } = setup({
      register: vi.fn().mockReturnValue(
        throwError(
          () =>
            new (class extends Error {
              readonly error = {
                error: {
                  code: 'EMAIL_ALREADY_USED',
                  message: 'Cet email est déjà utilisé.',
                },
              };
            })(),
        ),
      ),
    });
    const c = fixture.componentInstance;
    c['form'].setValue({
      firstName: 'Julien',
      lastName: 'Aguirre',
      birthDate: '1998-03-14',
      email: 'joueur@pumas.fr',
      password: 'motdepasse123',
    });
    c['submit']();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'déjà utilisé',
    );
  });

  it('affiche un message dédié en cas d’erreur de validation serveur (VALIDATION_ERROR)', () => {
    const { fixture } = setup({
      register: vi.fn().mockReturnValue(
        throwError(
          () =>
            new (class extends Error {
              readonly error = {
                error: { code: 'VALIDATION_ERROR', message: 'Corps invalide.' },
              };
            })(),
        ),
      ),
    });
    const c = fixture.componentInstance;
    c['form'].setValue({
      firstName: 'Julien',
      lastName: 'Aguirre',
      birthDate: '1998-03-14',
      email: 'joueur@pumas.fr',
      password: 'motdepasse123',
    });
    c['submit']();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'prénom, le nom et la date de naissance',
    );
  });

  it('propose un lien vers la page de connexion', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('a[routerLink="/login"]')).toBeTruthy();
  });

  it("utilise l'en-tête de page, sans titre ni sous-titre de carte", () => {
    const { fixture } = setup();
    const titles = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1',
    );
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Inscription');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__kicker')
        ?.textContent?.trim(),
    ).toBe('Mon compte');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.page__summary')
        ?.textContent,
    ).toContain('Votre compte est créé sans rôle');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('mat-card-title'),
    ).toBeNull();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('mat-card-subtitle'),
    ).toBeNull();
  });

  it("retire le résumé de l'en-tête après une inscription réussie", () => {
    const { fixture } = setup();
    fixture.componentInstance['form'].setValue({
      firstName: 'Julien',
      lastName: 'Aguirre',
      birthDate: '1998-03-14',
      email: 'j@x.fr',
      password: 'password123',
    });
    fixture.componentInstance['submit']();
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__summary')
        ?.matches(':empty'),
    ).toBe(true);
  });
});
