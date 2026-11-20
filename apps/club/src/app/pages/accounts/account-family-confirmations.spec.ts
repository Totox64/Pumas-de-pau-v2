import { AUTH_ERROR_CODES, type AccountDto } from '@pumas/shared-contracts';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { parentUnlinkConfirmation } from './account-family-confirmations';

const PARENT = {
  id: 'p',
  firstName: 'Marie',
  lastName: 'Etcheverry',
} as AccountDto;
const CHILD = {
  id: 'c',
  firstName: 'Léa',
  lastName: 'Etcheverry',
} as AccountDto;

function httpError(code: string): unknown {
  return { error: { error: { code, message: 'x' } } };
}

describe('parentUnlinkConfirmation', () => {
  it('textes de Délier', () => {
    const data = parentUnlinkConfirmation(
      PARENT,
      CHILD,
      { unlinkParent: vi.fn() },
      vi.fn(),
    );
    expect(data.kicker).toBe('Lien parent');
    expect(data.title).toBe('Délier Marie Etcheverry de Léa ?');
    expect(data.confirmLabel).toBe('Délier');
    expect(data.paragraphs).toBeUndefined();
    expect(data.items).toBeUndefined();
    expect(
      data.failureMessage?.(httpError(AUTH_ERROR_CODES.LAST_PARENT_FORBIDDEN)),
    ).toBe('Dernier parent d’un compte sans accès.');
    expect(data.failureMessage?.(httpError('X'))).toBe(
      'L’opération a échoué. Réessayez.',
    );
  });

  it('délie par les deux ids et rend le compte enfant mis à jour', () => {
    const unlinked = { ...CHILD, parentIds: [] } as AccountDto;
    const unlinkParent = vi.fn().mockReturnValue(of(unlinked));
    const onUnlinked = vi.fn();
    const data = parentUnlinkConfirmation(
      PARENT,
      CHILD,
      { unlinkParent },
      onUnlinked,
    );
    data.action?.('').subscribe();
    expect(unlinkParent).toHaveBeenCalledWith('c', 'p');
    expect(onUnlinked).toHaveBeenCalledWith(unlinked);
  });
});
