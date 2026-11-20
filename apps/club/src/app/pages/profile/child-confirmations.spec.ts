import { AUTH_ERROR_CODES, type ChildDto } from '@pumas/shared-contracts';
import { firstValueFrom, of } from 'rxjs';
import { vi } from 'vitest';
import {
  childAccessRemovalConfirmation,
  childDeleteConfirmation,
} from './child-confirmations';

const LEA: ChildDto = {
  id: 'k1',
  firstName: 'Léa',
  lastName: 'Etcheverry',
  birthDate: '2013-03-14',
  age: 13,
  minor: true,
  email: 'lea.etcheverry@exemple.fr',
  category: null,
  teams: [],
  licenceNumber: null,
  otherParent: null,
  lastBureauAdmin: false,
};

function httpError(code: string, status = 400): unknown {
  return { status, error: { error: { code, message: 'x' } } };
}

describe('childDeleteConfirmation', () => {
  it('textes de la suppression', () => {
    const children = { remove: vi.fn().mockReturnValue(of(undefined)) };
    const data = childDeleteConfirmation(
      { ...LEA, firstName: 'Hugo' },
      children,
    );

    expect(data.kicker).toBe('Suppression définitive');
    expect(data.tone).toBe('danger');
    expect(data.title).toBe('Supprimer le compte de Hugo Etcheverry ?');
    expect(data.items).toEqual([
      {
        text: 'Le compte, ses rôles, ses rattachements d’équipes et ses liens avec ses parents sont supprimés.',
      },
      { text: 'Ses sessions ouvertes sont révoquées immédiatement.' },
      {
        text: 'Sa fiche joueur du référentiel, si elle existe, est conservée.',
        kept: true,
      },
    ]);
    expect(data.confirmWord).toBe('SUPPRIMER');
    expect(data.confirmLabel).toBe('Supprimer');
    expect(data.passwordLabel).toBeUndefined();
  });

  it('l’action supprime le compte de l’enfant', async () => {
    const children = { remove: vi.fn().mockReturnValue(of(undefined)) };
    const data = childDeleteConfirmation(LEA, children);

    await firstValueFrom(data.action?.('') ?? of(undefined), {
      defaultValue: undefined,
    });
    expect(children.remove).toHaveBeenCalledWith('k1');
  });

  it('un compte délié entre-temps ferme la confirmation', () => {
    const data = childDeleteConfirmation(LEA, { remove: vi.fn() });

    expect(
      data.failureMessage?.(httpError(AUTH_ERROR_CODES.USER_NOT_FOUND, 404)),
    ).toBeNull();
    expect(
      data.failureMessage?.(
        httpError(AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN, 409),
      ),
    ).toBe('Léa est le dernier bureau admin du club.');
  });
});

describe('childAccessRemovalConfirmation', () => {
  it('textes du retrait d’accès', async () => {
    const updated = { ...LEA, email: null };
    const children = { removeAccess: vi.fn().mockReturnValue(of(updated)) };
    const onRemoved = vi.fn();
    const data = childAccessRemovalConfirmation(LEA, children, onRemoved);

    expect(data.kicker).toBe('Retrait de l’accès');
    expect(data.tone).toBe('danger');
    expect(data.title).toBe('Retirer l’accès de Léa ?');
    expect(data.items).toEqual([
      { text: 'Léa ne peut plus se connecter.' },
      { text: 'Son compte est conservé.', kept: true },
    ]);
    expect(data.passwordLabel).toBe('Votre mot de passe actuel');
    expect(data.confirmLabel).toBe('Retirer l’accès');
    expect(data.confirmWord).toBeUndefined();

    await firstValueFrom(data.action?.('secret') ?? of(undefined));
    expect(children.removeAccess).toHaveBeenCalledWith('k1', {
      currentPassword: 'secret',
    });
    expect(onRemoved).toHaveBeenCalledWith(updated);
  });

  it('refus du retrait d’accès', () => {
    const data = childAccessRemovalConfirmation(
      LEA,
      { removeAccess: vi.fn() },
      vi.fn(),
    );

    expect(
      data.failureMessage?.(
        httpError(AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD, 403),
      ),
    ).toBe('Mot de passe actuel incorrect.');
    expect(
      data.failureMessage?.(httpError(AUTH_ERROR_CODES.USER_NOT_FOUND, 404)),
    ).toBeNull();
    expect(
      data.failureMessage?.(
        httpError(AUTH_ERROR_CODES.ACCOUNT_WITHOUT_ACCESS, 409),
      ),
    ).toBeNull();
    expect(
      data.failureMessage?.(
        httpError(AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN, 409),
      ),
    ).toBe('Léa est le dernier bureau admin du club.');
  });
});
