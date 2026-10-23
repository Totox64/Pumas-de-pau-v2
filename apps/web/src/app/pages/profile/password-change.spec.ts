import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { ProfileService } from '../../core/profile/profile.service';
import { PasswordChange } from './password-change';

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

function setup(changePassword = vi.fn().mockReturnValue(of(undefined))) {
  const snackBar = { open: vi.fn() };
  const auth = { clearLocalSession: vi.fn() };
  TestBed.configureTestingModule({
    imports: [PasswordChange],
    providers: [
      provideNoopAnimations(),
      { provide: ProfileService, useValue: { changePassword } },
      { provide: MatSnackBar, useValue: snackBar },
      { provide: AuthService, useValue: auth },
    ],
  });
  const fixture = TestBed.createComponent(PasswordChange);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const input = (name: string) =>
    root.querySelector<HTMLInputElement>(`input[formControlName="${name}"]`)!;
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
    snackBar,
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
    const { changePassword, snackBar, submit, fill, input } = setup();
    fill('oldpassword', 'newpassword1');
    submit();

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'oldpassword',
      newPassword: 'newpassword1',
    });
    expect(input('currentPassword').value).toBe('');
    expect(input('newPassword').value).toBe('');
    expect(input('confirmation').value).toBe('');
    expect(snackBar.open).toHaveBeenCalledWith(
      'Mot de passe changé. Vos autres appareils ont été déconnectés.',
      undefined,
      { duration: 5000 },
    );
  });

  it('shows no required error under the emptied fields after a success', () => {
    const { snackBar, submit, fill } = setup();
    fill('oldpassword', 'newpassword1');
    submit();

    expect(snackBar.open).toHaveBeenCalled();
    expect(document.querySelectorAll('mat-error')).toHaveLength(0);
  });

  it('flags the current password field on INVALID_CURRENT_PASSWORD', () => {
    const { submit, fill, text, input, snackBar, fieldError, submitButton } =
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
    expect(snackBar.open).not.toHaveBeenCalled();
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

  it('clears a lost session (401) and hands the navigation to the page', () => {
    const { fixture, submit, fill, text, auth } = setup(
      vi.fn().mockReturnValue(
        throwError(() => ({
          status: 401,
          ...(httpError('UNAUTHENTICATED') as object),
        })),
      ),
    );
    const sessionLost = vi.fn();
    fixture.componentInstance.sessionLost.subscribe(sessionLost);
    fill('oldpassword', 'newpassword1');
    submit();

    expect(auth.clearLocalSession).toHaveBeenCalledTimes(1);
    expect(sessionLost).toHaveBeenCalledTimes(1);
    expect(text('error')).toBeUndefined();
  });

  it('still clears the session on a 401 received after being destroyed', () => {
    const late = new Subject<never>();
    const { fixture, fill, submit, auth, changePassword } = setup(
      vi.fn().mockReturnValue(late),
    );
    fill('oldpassword', 'newpassword1');
    submit();
    expect(changePassword).toHaveBeenCalledTimes(1);
    fixture.destroy();
    // A destroyed output drops an emit but warns (NG0953): no warning proves
    // that the block did not emit.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      late.error({ status: 401, ...(httpError('UNAUTHENTICATED') as object) });

      expect(auth.clearLocalSession).toHaveBeenCalledTimes(1);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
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
