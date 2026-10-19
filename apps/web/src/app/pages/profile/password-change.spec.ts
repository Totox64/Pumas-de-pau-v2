import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ProfileService } from '../../core/profile/profile.service';
import { PasswordChange } from './password-change';

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

function setup(changePassword = vi.fn().mockReturnValue(of(undefined))) {
  TestBed.configureTestingModule({
    imports: [PasswordChange],
    providers: [
      provideNoopAnimations(),
      { provide: ProfileService, useValue: { changePassword } },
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
  return { fixture, changePassword, input, submitButton, fill, text, submit };
}

describe('PasswordChange', () => {
  it('disables the button while the form is empty', () => {
    const { submitButton } = setup();
    expect(submitButton().disabled).toBe(true);
  });

  it('disables the button when the confirmation differs', () => {
    const { submitButton, fill, text } = setup();
    fill('oldpassword', 'newpassword1', 'newpassword2');
    expect(submitButton().disabled).toBe(true);
    expect(text('mismatch')).toBe('Les mots de passe ne correspondent pas.');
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
    const { changePassword, submit, fill, input, text } = setup();
    fill('oldpassword', 'newpassword1');
    submit();

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'oldpassword',
      newPassword: 'newpassword1',
    });
    expect(input('currentPassword').value).toBe('');
    expect(input('newPassword').value).toBe('');
    expect(input('confirmation').value).toBe('');
    expect(text('success')).toBe(
      'Mot de passe modifié. Vos autres appareils ont été déconnectés.',
    );
  });

  it('shows no required error under the emptied fields after a success', () => {
    const { submit, fill, text } = setup();
    fill('oldpassword', 'newpassword1');
    submit();

    expect(text('success')).toBeDefined();
    expect(document.querySelectorAll('mat-error')).toHaveLength(0);
  });

  it('shows the incorrect current password message on INVALID_CURRENT_PASSWORD', () => {
    const { submit, fill, text, input } = setup(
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

    expect(text('error')).toBe('Mot de passe actuel incorrect.');
    expect(text('success')).toBeUndefined();
    expect(input('newPassword').value).toBe('newpassword1');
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
});
