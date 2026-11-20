import { AUTH_ERROR_CODES, type AccountDto } from '@pumas/shared-contracts';
import { tap } from 'rxjs';
import type { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  GENERIC_FAILURE,
  type ConfirmDialogData,
} from '../../shared/dialog/confirm-dialog';

/**
 * Unlinking a parent from a child account (design screen 08, shared dialog
 * DT-047). The dialog runs the `DELETE` itself, hands the updated child
 * account to `onUnlinked` and keeps any refusal inline.
 */
export function parentUnlinkConfirmation(
  parent: AccountDto,
  child: AccountDto,
  accounts: Pick<AccountsService, 'unlinkParent'>,
  onUnlinked: (child: AccountDto) => void,
): ConfirmDialogData {
  return {
    kicker: 'Lien parent',
    title: `Délier ${parent.firstName} ${parent.lastName} de ${child.firstName} ?`,
    confirmLabel: 'Délier',
    action: () =>
      accounts.unlinkParent(child.id, parent.id).pipe(tap(onUnlinked)),
    failureMessage: (err) =>
      apiErrorCode(err) === AUTH_ERROR_CODES.LAST_PARENT_FORBIDDEN
        ? 'Dernier parent d’un compte sans accès.'
        : GENERIC_FAILURE,
  };
}
