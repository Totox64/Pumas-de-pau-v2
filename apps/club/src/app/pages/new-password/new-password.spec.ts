import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { PasswordResetService } from '../../core/auth/password-reset.service';
import { NewPassword } from './new-password';

const EMAIL = 's.bidegain@example.com';
const INVALID_TEXT =
  "Ce lien n'est plus valable. Il a expiré, a déjà servi ou a été remplacé par un lien plus récent.";

const invalidLink = () =>
  throwError(
    () =>
      new HttpErrorResponse({
        status: 400,
        error: { error: { code: 'RESET_LINK_INVALID', message: 'x' } },
      }),
  );
const serverError = () =>
  throwError(() => new HttpErrorResponse({ status: 500 }));

interface Options {
  token?: string | null;
  check?: ReturnType<typeof vi.fn>;
  reset?: ReturnType<typeof vi.fn>;
  currentEmail?: string | null;
}

function setup(options: Options = {}) {
  const check = options.check ?? vi.fn().mockReturnValue(of({ email: EMAIL }));
  const reset = options.reset ?? vi.fn().mockReturnValue(of(undefined));
  const clearLocalSession = vi.fn();
  const currentEmail = options.currentEmail ?? null;
  const token = options.token === undefined ? 'abc' : options.token;
  TestBed.configureTestingModule({
    imports: [NewPassword],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: PasswordResetService, useValue: { check, reset } },
      {
        provide: AuthService,
        useValue: {
          currentUser: signal(currentEmail ? { email: currentEmail } : null),
          clearLocalSession,
        },
      },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            queryParamMap: convertToParamMap(
              token === null ? {} : { jeton: token },
            ),
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(NewPassword);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const type = (label: string, value: string) => {
    const field = Array.from(el.querySelectorAll('mat-form-field')).find((f) =>
      f.querySelector('mat-label')?.textContent?.includes(label),
    );
    const input = field?.querySelector('input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  const submitButton = () =>
    el.querySelector('button[type="submit"]') as HTMLButtonElement;
  const fillValid = () => {
    type('Nouveau mot de passe', 'nouveau-mdp');
    type('Confirmation', 'nouveau-mdp');
  };
  const submit = () => {
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();
  };
  return {
    fixture,
    el,
    check,
    reset,
    clearLocalSession,
    type,
    submitButton,
    fillValid,
    submit,
  };
}

describe('NewPassword (page nouveau mot de passe — DF-020)', () => {
  it('cadre la page en largeur slim', () => {
    const { fixture } = setup();
    const host = (fixture.nativeElement as HTMLElement).querySelector(
      'app-page',
    );
    expect(host?.classList.contains('page--slim')).toBe(true);
  });

  it("vérifie le jeton une seule fois à l'ouverture", () => {
    const { check } = setup();
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith('abc');
  });

  it("affiche « Vérification du lien… » et un indicateur de progression pendant l'attente", () => {
    const { el } = setup({ check: vi.fn().mockReturnValue(new Subject()) });
    expect(el.textContent).toContain('Vérification du lien…');
    expect(el.querySelector('mat-progress-spinner')).not.toBeNull();
  });

  it.each([
    ['absent', null],
    ['vide', ''],
    ["fait d'espaces", '   '],
  ])('jeton %s : état lien non valable sans appel à check', (_label, token) => {
    const { el, check } = setup({ token });
    expect(check).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      INVALID_TEXT,
    );
  });

  it("rogne le jeton lu dans l'URL avant de le vérifier", () => {
    const { check } = setup({ token: '  abc\n' });
    expect(check).toHaveBeenCalledWith('abc');
  });

  it('lien non valable : alerte, lien « Demander un nouveau lien » et pas de formulaire', () => {
    const { el } = setup({ check: vi.fn().mockReturnValue(invalidLink()) });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      INVALID_TEXT,
    );
    const link = el.querySelector('a[href="/mot-de-passe-oublie"]');
    expect(link?.textContent).toContain('Demander un nouveau lien');
    expect(el.querySelector('form')).toBeNull();
  });

  it('erreur de vérification : alerte et bouton « Réessayer » qui rappelle check', () => {
    const { fixture, el, check } = setup({
      check: vi.fn().mockReturnValue(serverError()),
    });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "Le lien n'a pas pu être vérifié. Réessayez.",
    );
    const retry = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Réessayer'),
    ) as HTMLButtonElement;
    check.mockReturnValue(of({ email: EMAIL }));
    retry.click();
    fixture.detectChanges();
    expect(check).toHaveBeenCalledTimes(2);
    expect(el.querySelector('form')).not.toBeNull();
  });

  it('lien valable : affiche le compte, les champs, la note et un bouton désactivé', () => {
    const { el, submitButton } = setup();
    expect(el.textContent).toContain(`Compte : ${EMAIL}`);
    expect(el.textContent).toContain('Nouveau mot de passe');
    expect(el.textContent).toContain('Au moins 8 caractères.');
    expect(el.textContent).toContain('Confirmation');
    expect(el.textContent).toContain(
      'Vous serez déconnecté de tous vos appareils.',
    );
    expect(submitButton().textContent).toContain('Enregistrer le mot de passe');
    expect(submitButton().disabled).toBe(true);
    el.querySelectorAll('input').forEach((i) =>
      expect(i.getAttribute('autocomplete')).toBe('new-password'),
    );
  });

  it('chaque champ mot de passe a son œil', () => {
    const { el } = setup();
    const eyes = el.querySelectorAll('[data-testid="toggle-password"]');

    expect(eyes).toHaveLength(2);
    expect(eyes[0].getAttribute('aria-label')).toBe('Afficher le mot de passe');
  });

  it('erreur « Le nouveau mot de passe est requis. » après passage dans le champ', () => {
    const { el, type } = setup();
    type('Nouveau mot de passe', '');
    expect(el.textContent).toContain('Le nouveau mot de passe est requis.');
  });

  it('erreur « Au moins 8 caractères. » pour un mot de passe trop court', () => {
    const { el, type } = setup();
    type('Nouveau mot de passe', 'court');
    expect(el.querySelector('mat-error')?.textContent).toContain(
      'Au moins 8 caractères.',
    );
  });

  it('erreur « La confirmation est requise. » après passage dans le champ', () => {
    const { el, type } = setup();
    type('Confirmation', '');
    expect(el.textContent).toContain('La confirmation est requise.');
  });

  it('erreur « Les deux mots de passe ne correspondent pas. » en cas de discordance', () => {
    const { el, type } = setup();
    type('Nouveau mot de passe', 'nouveau-mdp');
    type('Confirmation', 'autre-mdp-x');
    expect(el.textContent).toContain(
      'Les deux mots de passe ne correspondent pas.',
    );
  });

  it('envoi valide : appelle reset une fois avec le jeton et le mot de passe', () => {
    const { reset, fillValid, submit } = setup({
      reset: vi.fn().mockReturnValue(new Subject()),
    });
    fillValid();
    submit();
    expect(reset).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledWith('abc', 'nouveau-mdp');
  });

  it("désactive le bouton pendant l'envoi", () => {
    const { fillValid, submit, submitButton } = setup({
      reset: vi.fn().mockReturnValue(new Subject()),
    });
    fillValid();
    expect(submitButton().disabled).toBe(false);
    submit();
    expect(submitButton().disabled).toBe(true);
  });

  it('succès : le formulaire disparaît, confirmation et lien « Se connecter » vers /login', () => {
    const { el, fillValid, submit } = setup();
    fillValid();
    submit();
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('[role="status"]')?.textContent).toContain(
      'Votre mot de passe est modifié. Vous pouvez vous connecter.',
    );
    const link = el.querySelector('a[href="/login"]');
    expect(link?.textContent).toContain('Se connecter');
    expect(el.querySelectorAll('a[href="/login"]')).toHaveLength(1);
    expect(el.textContent).not.toContain('Retour à la connexion');
  });

  it("reset en lien non valable : bascule dans l'état lien non valable", () => {
    const { el, fillValid, submit } = setup({
      reset: vi.fn().mockReturnValue(invalidLink()),
    });
    fillValid();
    submit();
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      INVALID_TEXT,
    );
  });

  it('reset en erreur serveur : alerte et formulaire conservé', () => {
    const { el, fillValid, submit } = setup({
      reset: vi.fn().mockReturnValue(serverError()),
    });
    fillValid();
    submit();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "Le mot de passe n'a pas pu être enregistré. Réessayez.",
    );
    expect(el.querySelector('form')).not.toBeNull();
  });

  it('succès avec le compte réinitialisé connecté : efface la session locale', () => {
    const { clearLocalSession, fillValid, submit } = setup({
      currentEmail: EMAIL,
    });
    fillValid();
    submit();
    expect(clearLocalSession).toHaveBeenCalledTimes(1);
  });

  it("succès avec un autre compte connecté : n'efface pas la session", () => {
    const { clearLocalSession, fillValid, submit } = setup({
      currentEmail: 'autre@example.org',
    });
    fillValid();
    submit();
    expect(clearLocalSession).not.toHaveBeenCalled();
  });

  it("succès sans personne de connecté : n'efface pas la session", () => {
    const { clearLocalSession, fillValid, submit } = setup();
    fillValid();
    submit();
    expect(clearLocalSession).not.toHaveBeenCalled();
  });
});
