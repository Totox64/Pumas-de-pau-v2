import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import type { UserDto } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { PushLoginTrigger } from '../../core/push/push-login-trigger';
import { Login } from './login';

const COACH: UserDto = {
  id: 'u1',
  email: 'coach@pumas.fr',
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  roles: ['coach'],
  diplomas: [],
  parentOfPlayer: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function setup(
  authOverrides: Partial<AuthService> = {},
  query: Record<string, string> = {},
  onLoginSucceeded: () => void = () => undefined,
) {
  const pushTrigger = { onLoginSucceeded: vi.fn(onLoginSucceeded) };
  const fakeAuth = {
    login: vi.fn().mockReturnValue(of(COACH)),
    ...authOverrides,
  } as unknown as AuthService;

  TestBed.configureTestingModule({
    imports: [Login],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: AuthService, useValue: fakeAuth },
      { provide: PushLoginTrigger, useValue: pushTrigger },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
    ],
  });

  const fixture = TestBed.createComponent(Login);
  const router = TestBed.inject(Router);
  fixture.detectChanges();
  return { fixture, fakeAuth, router, pushTrigger };
}

describe('Login (écran connexion — US-001)', () => {
  it('cadre la page en largeur slim', () => {
    const { fixture } = setup();
    const host = (fixture.nativeElement as HTMLElement).querySelector(
      'app-page',
    );
    expect(host?.classList.contains('page--slim')).toBe(true);
  });

  it('affiche un formulaire avec les champs email et mot de passe', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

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

    (compiled.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    expect(fakeAuth.login).not.toHaveBeenCalled();
    expect(compiled.textContent).toContain('requis');
  });

  it('appelle AuthService.login avec les identifiants saisis et navigue vers "/" en cas de succès', () => {
    const { fixture, fakeAuth, router } = setup();
    const navigateSpy = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);
    const compiled = fixture.nativeElement as HTMLElement;

    const emailInput = compiled.querySelector(
      'input[type="email"]',
    ) as HTMLInputElement;
    const passwordInput = compiled.querySelector(
      'input[type="password"]',
    ) as HTMLInputElement;
    emailInput.value = 'coach@pumas.fr';
    emailInput.dispatchEvent(new Event('input'));
    passwordInput.value = 'motdepasse123';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (compiled.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    expect(fakeAuth.login).toHaveBeenCalledWith({
      email: 'coach@pumas.fr',
      password: 'motdepasse123',
    });
    expect(navigateSpy).toHaveBeenCalledWith('/');
  });

  function submitValid(fixture: ComponentFixture<Login>): void {
    const compiled = fixture.nativeElement as HTMLElement;
    const emailInput = compiled.querySelector(
      'input[type="email"]',
    ) as HTMLInputElement;
    const passwordInput = compiled.querySelector(
      'input[type="password"]',
    ) as HTMLInputElement;
    emailInput.value = 'coach@pumas.fr';
    emailInput.dispatchEvent(new Event('input'));
    passwordInput.value = 'motdepasse123';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (compiled.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();
  }

  it.each([
    ['/comptes?filtre=sans-role', '/comptes?filtre=sans-role'],
    ['//evil.com', '/'],
    ['/login', '/'],
    ['https://evil.com', '/'],
  ])(
    'avec retour=%s, navigue vers %s après connexion',
    (returnPath, expected) => {
      const { fixture, router } = setup({}, { retour: returnPath });
      const navigateSpy = vi
        .spyOn(router, 'navigateByUrl')
        .mockResolvedValue(true);
      submitValid(fixture);
      expect(navigateSpy).toHaveBeenCalledWith(expected);
    },
  );

  it('tente l’activation des notifications une fois, avant la navigation', () => {
    const { fixture, router, pushTrigger } = setup();
    const navigateSpy = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);

    submitValid(fixture);

    expect(pushTrigger.onLoginSucceeded).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(
      pushTrigger.onLoginSucceeded.mock.invocationCallOrder[0],
    ).toBeLessThan(navigateSpy.mock.invocationCallOrder[0]);
  });

  it('navigue même si la tentative d’activation lève', () => {
    const { fixture, router } = setup({}, {}, () => {
      throw new Error('push');
    });
    const navigateSpy = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);

    submitValid(fixture);

    expect(navigateSpy).toHaveBeenCalledWith('/');
  });

  it('ne tente pas l’activation quand la connexion échoue', () => {
    const { fixture, pushTrigger } = setup({
      login: vi.fn().mockReturnValue(throwError(() => new Error('401'))),
    });

    submitValid(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Identifiants invalides.',
    );
    expect(pushTrigger.onLoginSucceeded).not.toHaveBeenCalled();
  });

  it('affiche un message d’erreur générique quand la connexion échoue (401)', () => {
    const { fixture } = setup({
      login: vi.fn().mockReturnValue(throwError(() => new Error('401'))),
    });
    const compiled = fixture.nativeElement as HTMLElement;

    const emailInput = compiled.querySelector(
      'input[type="email"]',
    ) as HTMLInputElement;
    const passwordInput = compiled.querySelector(
      'input[type="password"]',
    ) as HTMLInputElement;
    emailInput.value = 'coach@pumas.fr';
    emailInput.dispatchEvent(new Event('input'));
    passwordInput.value = 'mauvais-mot-de-passe';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (compiled.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Identifiants invalides');
  });

  it('propose un lien vers la page d’inscription', () => {
    const { fixture } = setup();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('a[routerLink="/register"]')).toBeTruthy();
  });

  it('propose « Mot de passe oublié ? » après le champ mot de passe et avant « Se connecter »', () => {
    const { fixture } = setup();
    const el = fixture.nativeElement as HTMLElement;
    const link = el.querySelector(
      'a[routerLink="/mot-de-passe-oublie"]',
    ) as HTMLElement;
    const password = el.querySelector('input[type="password"]') as HTMLElement;
    const submit = el.querySelector('button[type="submit"]') as HTMLElement;
    expect(link.textContent).toContain('Mot de passe oublié ?');
    expect(
      password.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      link.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(el.textContent).toContain("Pas encore de compte ? S'inscrire");
  });

  it("utilise l'en-tête de page, sans titre de carte", () => {
    const { fixture } = setup();
    const titles = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1',
    );
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Connexion');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('.page__kicker')
        ?.textContent?.trim(),
    ).toBe('Mon compte');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('mat-card-title'),
    ).toBeNull();
  });
});
