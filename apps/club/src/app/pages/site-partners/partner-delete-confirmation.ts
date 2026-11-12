import { PARTNERS_ERROR_CODES, type PartnerDto } from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import { partnerFailureMessage } from './partner-messages';

/**
 * Deletion of a partner (shared dialog, DT-047). A partner already gone
 * meets the intent: the dialog closes as confirmed.
 */
export function partnerDeleteConfirmation(
  partner: PartnerDto,
  action: () => Observable<unknown>,
): ConfirmDialogData {
  return {
    tone: 'danger',
    kicker: 'Suppression',
    title: `Supprimer « ${partner.name} » ?`,
    paragraphs: ['Son logo ne sera plus affiché sur le site.'],
    confirmLabel: 'Supprimer',
    action,
    failureMessage: (err) =>
      apiErrorCode(err) === PARTNERS_ERROR_CODES.NOT_FOUND
        ? null
        : partnerFailureMessage(err, {}),
  };
}
