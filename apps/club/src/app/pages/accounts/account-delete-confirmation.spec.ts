import { AUTH_ERROR_CODES } from '@pumas/shared-contracts';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { accountDeleteConfirmation } from './account-delete-confirmation';

const ACCOUNT = { id: 'a', firstName: 'Sophie', lastName: 'Bidegain' };

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

describe('accountDeleteConfirmation', () => {
  it('annonce une suppression définitive confirmée par SUPPRIMER', () => {
    const data = accountDeleteConfirmation(ACCOUNT, { remove: vi.fn() }, []);

    expect(data.title).toBe('Supprimer le compte de Sophie Bidegain ?');
    expect(data.kicker).toBe('Suppression définitive');
    expect(data.tone).toBe('danger');
    expect(data.confirmWord).toBe('SUPPRIMER');
    expect(data.confirmLabel).toBe('Supprimer');
    expect(data.items).toEqual([
      {
        text: 'Le compte, ses rôles et ses rattachements d’équipes sont supprimés.',
      },
      { text: 'Ses sessions ouvertes sont révoquées immédiatement.' },
      {
        text: 'Sa fiche joueur du référentiel, si elle existe, est conservée.',
        kept: true,
      },
    ]);
  });

  it('supprime le compte par son id', () => {
    const remove = vi.fn().mockReturnValue(of(undefined));
    const data = accountDeleteConfirmation(ACCOUNT, { remove }, []);

    data.action?.().subscribe();

    expect(remove).toHaveBeenCalledWith('a');
  });

  it.each([
    [
      AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN,
      'Le club doit conserver au moins un compte bureau admin.',
    ],
    [
      AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN,
      'Vous ne pouvez pas supprimer votre propre compte.',
    ],
    [AUTH_ERROR_CODES.USER_NOT_FOUND, 'Ce compte n’existe plus.'],
    ['X', 'La suppression a échoué. Réessayez.'],
  ])('traduit %s', (code, message) => {
    const data = accountDeleteConfirmation(ACCOUNT, { remove: vi.fn() }, []);

    expect(data.failureMessage?.(httpError(code))).toBe(message);
  });

  it('nomme les enfants dont le compte est le seul parent', () => {
    const error = httpError(AUTH_ERROR_CODES.SOLE_PARENT_FORBIDDEN);
    const one = accountDeleteConfirmation(ACCOUNT, { remove: vi.fn() }, [
      { firstName: 'Hugo', lastName: 'Etcheverry' },
    ]);
    expect(one.failureMessage?.(error)).toBe(
      'Seul parent de Hugo Etcheverry (sans accès). Supprimez Hugo ou reliez-lui un autre parent d’abord.',
    );
    const two = accountDeleteConfirmation(ACCOUNT, { remove: vi.fn() }, [
      { firstName: 'Hugo', lastName: 'Etcheverry' },
      { firstName: 'Léa', lastName: 'Etcheverry' },
    ]);
    expect(two.failureMessage?.(error)).toBe(
      'Seul parent de Hugo Etcheverry et Léa Etcheverry (sans accès). Supprimez ces comptes ou reliez-leur un autre parent d’abord.',
    );
    const three = accountDeleteConfirmation(ACCOUNT, { remove: vi.fn() }, [
      { firstName: 'Hugo', lastName: 'Etcheverry' },
      { firstName: 'Léa', lastName: 'Etcheverry' },
      { firstName: 'Nina', lastName: 'Etcheverry' },
    ]);
    expect(three.failureMessage?.(error)).toBe(
      'Seul parent de Hugo Etcheverry, Léa Etcheverry et Nina Etcheverry (sans accès). Supprimez ces comptes ou reliez-leur un autre parent d’abord.',
    );
  });

  it('sans enfant connu, le refus seul parent reprend le message du serveur', () => {
    const data = accountDeleteConfirmation(ACCOUNT, { remove: vi.fn() }, []);

    expect(
      data.failureMessage?.({
        error: {
          error: {
            code: AUTH_ERROR_CODES.SOLE_PARENT_FORBIDDEN,
            message: 'Seul parent d’un compte sans accès : Hugo Etcheverry.',
          },
        },
      }),
    ).toBe('Seul parent d’un compte sans accès : Hugo Etcheverry.');
  });
});
