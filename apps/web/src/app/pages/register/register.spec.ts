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
  role: 'membre-joueur',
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

function fillForm(compiled: HTMLElement, email: string, password: string): void {
  const emailInput = compiled.querySelector(
    'input[type="email"]',
  ) as HTMLInputElement;
  const passwordInput = compiled.querySelector(
    'input[type="password"]',
  ) as HTMLInputElement;
  emailInput.value = email;
  emailInput.dispatchEvent(new Event('input'));
  passwordInput.value = password;
  passwordInput.dispatchEvent(new Event('input'));
}

function submit(compiled: HTMLElement): void {
  (compiled.querySelector('form') as HTMLFormElement).dispatchEvent(
    new Event('submit'),
  );
}

describe('Register (écran inscription — US-001)', () => {
  it('affiche un formulaire avec les champs email et mot de passe', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('input[type="email"]')).toBeTruthy();
    expect(compiled.querySelector('input[type="password"]')).toBeTruthy();
    expect(compiled.querySelector('button[type="submit"]')).toBeTruthy();
  });

  it('ne soumet pas et affiche les erreurs de validation si le formulaire est vide', () => {
    const { fixture, fakeAuth } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    submit(compiled);
    fixture.detectChanges();

    expect(fakeAuth.register).not.toHaveBeenCalled();
    expect(compiled.textContent).toContain('requis');
  });

  it('affiche une erreur si le mot de passe fait moins de 8 caractères', () => {
    const { fixture, fakeAuth } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    fillForm(compiled, 'joueur@pumas.fr', 'court1');
    fixture.detectChanges();
    submit(compiled);
    fixture.detectChanges();

    expect(fakeAuth.register).not.toHaveBeenCalled();
    expect(compiled.textContent).toContain('8 caractères');
  });

  it("appelle AuthService.register puis affiche un message de succès sans redirection automatique", () => {
    const { fixture, fakeAuth } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    fillForm(compiled, 'joueur@pumas.fr', 'motdepasse123');
    fixture.detectChanges();
    submit(compiled);
    fixture.detectChanges();

    expect(fakeAuth.register).toHaveBeenCalledWith({
      email: 'joueur@pumas.fr',
      password: 'motdepasse123',
    });
    expect(compiled.textContent).toContain('Inscription réussie');
    expect(compiled.querySelector('a[routerLink="/login"]')).toBeTruthy();
  });

  it('affiche un message dédié quand l’email est déjà utilisé (409)', () => {
    const { fixture } = setup({
      register: vi.fn().mockReturnValue(
        throwError(
          () =>
            new (class extends Error {
              readonly error = {
                error: { code: 'EMAIL_ALREADY_USED', message: 'Cet email est déjà utilisé.' },
              };
            })(),
        ),
      ),
    });
    const compiled = fixture.nativeElement as HTMLElement;

    fillForm(compiled, 'joueur@pumas.fr', 'motdepasse123');
    fixture.detectChanges();
    submit(compiled);
    fixture.detectChanges();

    expect(compiled.textContent).toContain('déjà utilisé');
  });

  it('propose un lien vers la page de connexion', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('a[routerLink="/login"]')).toBeTruthy();
  });
});
