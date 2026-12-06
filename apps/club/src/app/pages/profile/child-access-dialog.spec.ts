import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  AUTH_ERROR_CODES,
  EMPTY_CONTACT_DETAILS,
  type ChildDto,
} from '@pumas/shared-contracts';
import { EMPTY, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ChildrenService } from '../../core/profile/children.service';
import { SnackService } from '../../shared/snack-bar/snack.service';
import {
  ChildAccessDialog,
  type ChildAccessDialogData,
} from './child-access-dialog';

const HUGO: ChildDto = {
  id: 'k2',
  firstName: 'Hugo',
  lastName: 'Etcheverry',
  birthDate: '2017-09-02',
  age: 9,
  minor: true,
  email: null,
  teams: [],
  licenceNumber: null,
  otherParent: null,
  lastBureauAdmin: false,
  contactDetails: EMPTY_CONTACT_DETAILS,
};

const LEA: ChildDto = {
  ...HUGO,
  id: 'k1',
  firstName: 'Léa',
  email: 'lea.etcheverry@exemple.fr',
};

function httpError(code: string, status = 400): unknown {
  return { status, error: { error: { code, message: 'x' } } };
}

function setup(data: ChildAccessDialogData) {
  const close = vi.fn();
  const children = {
    giveAccess: vi
      .fn()
      .mockReturnValue(of({ ...HUGO, email: 'hugo@exemple.fr' })),
    changeEmail: vi
      .fn()
      .mockReturnValue(of({ ...LEA, email: 'lea.etche@exemple.fr' })),
  };
  const snack = { show: vi.fn(() => EMPTY) };
  TestBed.configureTestingModule({
    imports: [ChildAccessDialog],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: ChildrenService, useValue: children },
      { provide: SnackService, useValue: snack },
      { provide: MatDialogRef, useValue: { close, disableClose: false } },
    ],
  });
  const fixture = TestBed.createComponent(ChildAccessDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, close, children, snack };
}

function setInput(el: HTMLElement, name: string, value: string): void {
  const input = el.querySelector(
    `[formControlName="${name}"], [data-testid="${name}"]`,
  ) as HTMLInputElement | undefined;
  if (!input) throw new Error(`No field ${name}`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function submitButton(el: HTMLElement): HTMLButtonElement {
  return el.querySelector('[data-testid="submit-access"]') as HTMLButtonElement;
}

function fieldError(el: HTMLElement, name: string): string | undefined {
  return el
    .querySelector(`[formControlName="${name}"], [data-testid="${name}"]`)
    ?.closest('mat-form-field')
    ?.querySelector('mat-error')
    ?.textContent?.trim();
}

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('ChildAccessDialog', () => {
  it('donner l’accès : textes et champs', () => {
    const { el } = setup({ mode: 'give', child: HUGO });

    expect(text(el.querySelector('.app-dialog__kicker'))).toBe('Accès de Hugo');
    expect(text(el.querySelector('.app-dialog__title'))).toBe(
      'Donner l’accès à Hugo',
    );
    const labels = Array.from(el.querySelectorAll('mat-label')).map(text);
    expect(labels).toEqual([
      'Email de Hugo',
      'Mot de passe de Hugo',
      'Votre mot de passe actuel',
    ]);
    expect(text(el.querySelector('mat-hint'))).toBe('Au moins 8 caractères.');
    expect(
      el.querySelector('.child-access__reauth [data-testid="currentPassword"]'),
    ).not.toBeNull();
    expect(text(submitButton(el))).toBe('Donner l’accès');
  });

  it('le bouton d’œil montre et masque le mot de passe de l’enfant', () => {
    const { fixture, el } = setup({ mode: 'give', child: HUGO });
    const input = el.querySelector(
      '[data-testid="password"]',
    ) as HTMLInputElement;
    const eye = el.querySelector(
      '[data-testid="toggle-password"]',
    ) as HTMLButtonElement;

    expect(input.type).toBe('password');
    expect(text(eye.querySelector('mat-icon'))).toBe('visibility');
    eye.click();
    fixture.detectChanges();
    expect(input.type).toBe('text');
    expect(text(eye.querySelector('mat-icon'))).toBe('visibility_off');
  });

  it('le mot de passe actuel du parent a son propre œil', () => {
    const { fixture, el } = setup({ mode: 'give', child: HUGO });
    const eyes = el.querySelectorAll<HTMLButtonElement>(
      '[data-testid="toggle-password"]',
    );
    const input = (name: string) =>
      el.querySelector(`[data-testid="${name}"]`) as HTMLInputElement;

    expect(eyes).toHaveLength(2);
    eyes[1].click();
    fixture.detectChanges();
    expect(input('currentPassword').type).toBe('text');
    expect(input('password').type).toBe('password');
  });

  it('le mot de passe de l’enfant doit faire 8 caractères', () => {
    const { fixture, el } = setup({ mode: 'give', child: HUGO });
    setInput(el, 'email', 'hugo@exemple.fr');
    setInput(el, 'password', '1234567');
    setInput(el, 'currentPassword', 'parent-secret');
    fixture.detectChanges();

    expect(submitButton(el).disabled).toBe(true);
    setInput(el, 'password', '12345678');
    fixture.detectChanges();
    expect(submitButton(el).disabled).toBe(false);
  });

  it('le mot de passe faux s’affiche à son champ, l’email reste sans erreur', () => {
    const { fixture, el, children, close } = setup({
      mode: 'give',
      child: HUGO,
    });
    children.giveAccess.mockReturnValue(
      throwError(() =>
        httpError(AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD, 403),
      ),
    );
    setInput(el, 'email', 'hugo@exemple.fr');
    setInput(el, 'password', 'pumas2026');
    setInput(el, 'currentPassword', 'wrong');
    fixture.detectChanges();
    submitButton(el).click();
    fixture.detectChanges();

    expect(fieldError(el, 'currentPassword')).toBe(
      'Mot de passe actuel incorrect.',
    );
    expect(fieldError(el, 'email')).toBeUndefined();
    expect(close).not.toHaveBeenCalled();
  });

  it('l’email déjà pris s’affiche à son champ', () => {
    const { fixture, el, children } = setup({ mode: 'give', child: HUGO });
    children.giveAccess.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.EMAIL_ALREADY_USED, 409)),
    );
    setInput(el, 'email', 'julien.etcheverry@exemple.fr');
    setInput(el, 'password', 'pumas2026');
    setInput(el, 'currentPassword', 'parent-secret');
    fixture.detectChanges();
    submitButton(el).click();
    fixture.detectChanges();

    expect(fieldError(el, 'email')).toBe('Cet email est déjà utilisé.');
    expect(fieldError(el, 'currentPassword')).toBeUndefined();
  });

  it('l’accès donné ferme le dialogue avec l’enfant à jour', () => {
    const { fixture, el, children, close, snack } = setup({
      mode: 'give',
      child: HUGO,
    });
    setInput(el, 'email', ' hugo@exemple.fr ');
    setInput(el, 'password', 'pumas2026');
    setInput(el, 'currentPassword', 'parent-secret');
    fixture.detectChanges();
    submitButton(el).click();

    expect(children.giveAccess).toHaveBeenCalledWith('k2', {
      email: 'hugo@exemple.fr',
      password: 'pumas2026',
      currentPassword: 'parent-secret',
    });
    expect(close).toHaveBeenCalledWith({
      child: { ...HUGO, email: 'hugo@exemple.fr' },
    });
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Accès donné à Hugo.',
      }),
    );
  });

  it('le mode email n’a pas de champ mot de passe de l’enfant', () => {
    const { el } = setup({ mode: 'email', child: LEA });

    expect(el.querySelectorAll('input[type="password"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="password"]')).toBeNull();
    expect(text(el.querySelector('.app-dialog__kicker'))).toBe('Accès de Léa');
    expect(text(el.querySelector('.app-dialog__title'))).toBe(
      'Changer l’email de Léa',
    );
    expect(text(el.querySelector('.app-dialog__meta'))).toBe(
      'Email actuel : lea.etcheverry@exemple.fr',
    );
    expect(text(el.querySelector('mat-label'))).toBe('Nouvel email de Léa');
    expect(text(submitButton(el))).toBe('Changer l’email');
  });

  it('l’email changé ferme le dialogue avec l’enfant à jour', () => {
    const { fixture, el, children, close, snack } = setup({
      mode: 'email',
      child: LEA,
    });
    setInput(el, 'email', 'lea.etche@exemple.fr');
    setInput(el, 'currentPassword', 'parent-secret');
    fixture.detectChanges();
    submitButton(el).click();

    expect(children.changeEmail).toHaveBeenCalledWith('k1', {
      email: 'lea.etche@exemple.fr',
      currentPassword: 'parent-secret',
    });
    expect(close).toHaveBeenCalledWith({
      child: { ...LEA, email: 'lea.etche@exemple.fr' },
    });
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Email de Léa changé.',
      }),
    );
  });

  it('un compte délié entre-temps ferme le dialogue sans enfant', () => {
    const { fixture, el, children, close, snack } = setup({
      mode: 'email',
      child: LEA,
    });
    children.changeEmail.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.USER_NOT_FOUND, 404)),
    );
    setInput(el, 'email', 'lea.etche@exemple.fr');
    setInput(el, 'currentPassword', 'parent-secret');
    fixture.detectChanges();
    submitButton(el).click();

    expect(close).toHaveBeenCalledWith({ child: null });
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'Ce compte n’est plus relié au vôtre.',
      }),
    );
  });

  it.each([
    ['give', HUGO, AUTH_ERROR_CODES.ACCESS_ALREADY_GIVEN, 'Hugo'],
    ['email', LEA, AUTH_ERROR_CODES.ACCOUNT_WITHOUT_ACCESS, 'Léa'],
  ] as const)(
    'un accès changé entre-temps ferme le dialogue sans enfant (%s)',
    (mode, child, code, firstName) => {
      const { fixture, el, children, close, snack } = setup({ mode, child });
      const failure = throwError(() => httpError(code, 409));
      children.giveAccess.mockReturnValue(failure);
      children.changeEmail.mockReturnValue(failure);
      setInput(el, 'email', 'nouvel@exemple.fr');
      if (mode === 'give') setInput(el, 'password', 'child-pass-1');
      setInput(el, 'currentPassword', 'parent-secret');
      fixture.detectChanges();
      submitButton(el).click();

      expect(close).toHaveBeenCalledWith({ child: null });
      expect(snack.show).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'error',
          message: `L’accès de ${firstName} a changé entre-temps.`,
        }),
      );
    },
  );

  it('les champs vides disent qu’ils sont requis', () => {
    const { fixture, el } = setup({ mode: 'give', child: HUGO });
    for (const name of ['email', 'password', 'currentPassword']) {
      const input = el.querySelector(
        `[formControlName="${name}"], [data-testid="${name}"]`,
      ) as HTMLInputElement;
      input.dispatchEvent(new Event('blur'));
    }
    fixture.detectChanges();

    expect(fieldError(el, 'email')).toBe('L’email est requis.');
    expect(fieldError(el, 'password')).toBe('Le mot de passe est requis.');
    expect(fieldError(el, 'currentPassword')).toBe(
      'Le mot de passe actuel est requis.',
    );
  });
});
