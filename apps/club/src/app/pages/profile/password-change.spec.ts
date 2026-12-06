import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import { defer, EMPTY, NEVER, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { ProfileService } from '../../core/profile/profile.service';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { PasswordChange } from './password-change';

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

function setup(changePassword = vi.fn().mockReturnValue(of(undefined))) {
  const snack = { show: vi.fn(() => EMPTY) };
  const auth = { sessionRenewed: vi.fn(), clearLocalSession: vi.fn() };
  TestBed.configureTestingModule({
    imports: [PasswordChange],
    providers: [
      provideNoopAnimations(),
      { provide: ProfileService, useValue: { changePassword } },
      { provide: SnackService, useValue: snack },
      { provide: AuthService, useValue: auth },
    ],
  });
  const fixture = TestBed.createComponent(PasswordChange);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const input = (name: string) =>
    root.querySelector<HTMLInputElement>(`input[data-testid="${name}"]`)!;
  const type = (name: string, value: string) => {
    const el = input(name);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const submitButton = () =>
    root.querySelector<HTMLButtonElement>('[data-testid="submit"]')!;
  const fill = (current: string, next: string, confirmation = next) => {
    type('currentPassword', current);
    type('newPassword', next);
    type('confirmation', confirmation);
  };
  const text = (testId: string) =>
    root.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim();
  const submit = () => {
    submitButton().click();
    fixture.detectChanges();
  };
  const fieldError = (name: string) =>
    input(name)
      .closest('mat-form-field')
      ?.querySelector('mat-error')
      ?.textContent?.trim();
  return {
    fixture,
    root,
    changePassword,
    snack,
    auth,
    input,
    submitButton,
    fill,
    text,
    submit,
    fieldError,
    type,
  };
}

describe('PasswordChange', () => {
  it('chaque champ a son œil, masqué par défaut', () => {
    const { root } = setup();

    expect(
      root.querySelectorAll('[data-testid="toggle-password"]'),
    ).toHaveLength(3);
    expect(root.querySelectorAll('input[type="password"]')).toHaveLength(3);
  });

  it('shows the length rule and warns that other devices get signed out', () => {
    const { root } = setup();

    expect(root.querySelector('h2')?.textContent).toContain('Mot de passe');
    expect(root.textContent).toContain('Au moins 8 caractères.');
    expect(root.textContent).toContain(
      'Vos autres appareils seront déconnectés. Cet appareil reste connecté.',
    );
  });

  it('disables the button while the form is empty', () => {
    const { submitButton } = setup();
    expect(submitButton().disabled).toBe(true);
  });

  it('disables the button when the confirmation differs', () => {
    const { submitButton, fill, text } = setup();
    fill('oldpassword', 'newpassword1', 'newpassword2');
    expect(submitButton().disabled).toBe(true);
    expect(text('mismatch')).toBe(
      'Les deux mots de passe ne correspondent pas.',
    );
  });

  it('disables the button when the new password is too short', () => {
    const { submitButton, fill } = setup();
    fill('oldpassword', 'short');
    expect(submitButton().disabled).toBe(true);
  });

  it('enables the button when the form is valid', () => {
    const { submitButton, fill } = setup();
    fill('oldpassword', 'newpassword1');
    expect(submitButton().disabled).toBe(false);
  });

  it('sends only the current and new passwords, clears the fields and confirms', () => {
    const { changePassword, snack, submit, fill, input } = setup();
    fill('oldpassword', 'newpassword1');
    submit();

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'oldpassword',
      newPassword: 'newpassword1',
    });
    expect(input('currentPassword').value).toBe('');
    expect(input('newPassword').value).toBe('');
    expect(input('confirmation').value).toBe('');
    expect(snack.show).toHaveBeenCalledWith({
      kind: 'success',
      message: 'Mot de passe changé. Vos autres appareils ont été déconnectés.',
      duration: 5000,
    });
  });

  it('champs affichés masqués à nouveau après un changement réussi', () => {
    const { fixture, root, snack, submit, fill } = setup();
    root
      .querySelectorAll<HTMLButtonElement>('[data-testid="toggle-password"]')
      .forEach((eye) => eye.click());
    fixture.detectChanges();
    expect(root.querySelectorAll('input[type="text"]')).toHaveLength(3);

    fill('oldpassword', 'newpassword1');
    submit();

    expect(snack.show).toHaveBeenCalled();
    expect(root.querySelectorAll('input[type="password"]')).toHaveLength(3);
  });

  it('shows no required error under the emptied fields after a success', () => {
    const { snack, submit, fill } = setup();
    fill('oldpassword', 'newpassword1');
    submit();

    expect(snack.show).toHaveBeenCalled();
    expect(document.querySelectorAll('mat-error')).toHaveLength(0);
  });

  it('flags the current password field on INVALID_CURRENT_PASSWORD', () => {
    const { submit, fill, text, input, snack, fieldError, submitButton } =
      setup(
        vi
          .fn()
          .mockReturnValue(
            throwError(() =>
              httpError(AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD),
            ),
          ),
      );
    fill('wrongpassword', 'newpassword1');
    submit();

    expect(fieldError('currentPassword')).toBe(
      'Mot de passe actuel incorrect.',
    );
    expect(text('error')).toBeUndefined();
    expect(snack.show).not.toHaveBeenCalled();
    expect(input('newPassword').value).toBe('newpassword1');
    expect(submitButton().disabled).toBe(true);
  });

  it('clears the incorrect password error once the field is edited', () => {
    const { submit, fill, fieldError, type, submitButton } = setup(
      vi
        .fn()
        .mockReturnValue(
          throwError(() =>
            httpError(AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD),
          ),
        ),
    );
    fill('wrongpassword', 'newpassword1');
    submit();
    type('currentPassword', 'otherpassword');

    expect(fieldError('currentPassword')).toBeUndefined();
    expect(submitButton().disabled).toBe(false);
  });

  it('does nothing locally on a 401 (the interceptor owns it)', () => {
    const { submit, fill, text, auth, snack } = setup(
      vi.fn().mockReturnValue(
        throwError(() => ({
          status: 401,
          ...(httpError('UNAUTHENTICATED') as object),
        })),
      ),
    );
    fill('oldpassword', 'newpassword1');
    submit();

    expect(text('error')).toBeUndefined();
    expect(auth.clearLocalSession).not.toHaveBeenCalled();
    // Only the mark taken before sending: no renewal on a failure.
    expect(auth.sessionRenewed).toHaveBeenCalledTimes(1);
    expect(snack.show).not.toHaveBeenCalled();
  });

  it('marks the session rotation before sending the request', () => {
    let renewalsAtSend = -1;
    const ctx = setup(
      vi.fn(() =>
        defer(() => {
          renewalsAtSend = ctx.auth.sessionRenewed.mock.calls.length;
          return NEVER;
        }),
      ),
    );
    ctx.fill('oldpassword', 'newpassword1');
    ctx.submit();

    expect(renewalsAtSend).toBe(1);
  });

  it('marks the session rotation again on a 204', () => {
    const { submit, fill, auth } = setup();
    fill('oldpassword', 'newpassword1');
    submit();

    expect(auth.sessionRenewed).toHaveBeenCalledTimes(2);
  });

  it('shows a generic message on any other error', () => {
    const { submit, fill, text } = setup(
      vi.fn().mockReturnValue(throwError(() => httpError('INTERNAL_ERROR'))),
    );
    fill('oldpassword', 'newpassword1');
    submit();

    expect(text('error')).toBe(
      'Enregistrement impossible, réessayez plus tard.',
    );
  });

  it('clears the generic message once a field is edited', () => {
    const { submit, fill, text, type } = setup(
      vi.fn().mockReturnValue(throwError(() => httpError('INTERNAL_ERROR'))),
    );
    fill('oldpassword', 'newpassword1');
    submit();
    type('newPassword', 'newpassword2');

    expect(text('error')).toBeUndefined();
  });
});
