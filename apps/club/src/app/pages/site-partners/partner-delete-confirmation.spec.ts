import { HttpErrorResponse } from '@angular/common/http';
import { PARTNERS_ERROR_CODES, type PartnerDto } from '@pumas/shared-contracts';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { partnerDeleteConfirmation } from './partner-delete-confirmation';

const PARTNER: PartnerDto = {
  id: 'p-5',
  name: 'Totem',
  url: 'https://www.totem-vision.com',
  group: 'special',
  logoFileName: 'p-5.png',
};

function apiError(code: string, status: number): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { error: { code, message: 'x' } },
  });
}

describe('partnerDeleteConfirmation', () => {
  it('textes de la suppression, ton danger', () => {
    const data = partnerDeleteConfirmation(PARTNER, () => of(null));
    expect(data.tone).toBe('danger');
    expect(data.kicker).toBe('Suppression');
    expect(data.title).toBe('Supprimer « Totem » ?');
    expect(data.paragraphs).toEqual([
      'Son logo ne sera plus affiché sur le site.',
    ]);
    expect(data.confirmLabel).toBe('Supprimer');
  });

  it('l’action est celle fournie', () => {
    const action = vi.fn(() => of(null));
    const data = partnerDeleteConfirmation(PARTNER, action);
    data.action?.('');
    expect(action).toHaveBeenCalledOnce();
  });

  it('partenaire déjà supprimé : l’intention est atteinte (null)', () => {
    const data = partnerDeleteConfirmation(PARTNER, () => of(null));
    expect(
      data.failureMessage?.(apiError(PARTNERS_ERROR_CODES.NOT_FOUND, 404)),
    ).toBeNull();
  });

  it('autre échec : message de l’opération', () => {
    const data = partnerDeleteConfirmation(PARTNER, () => of(null));
    expect(
      data.failureMessage?.(
        apiError(PARTNERS_ERROR_CODES.STORAGE_UNAVAILABLE, 502),
      ),
    ).toBe("L'opération a échoué. Réessayez.");
  });
});
