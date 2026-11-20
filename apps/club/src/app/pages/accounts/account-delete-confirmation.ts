import { AUTH_ERROR_CODES, type AccountDto } from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { apiErrorCode, apiErrorMessage } from '../../core/http/api-error';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';

const FAILURES: Readonly<Record<string, string>> = {
  [AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN]:
    'Le club doit conserver au moins un compte bureau admin.',
  [AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN]:
    'Vous ne pouvez pas supprimer votre propre compte.',
  [AUTH_ERROR_CODES.USER_NOT_FOUND]: 'Ce compte n’existe plus.',
};

/**
 * Permanent deletion of an account, confirmed by typing a word (design
 * screen 04, shared dialog DT-047). The dialog runs the `DELETE` itself and
 * keeps any refusal inline. A `SOLE_PARENT_FORBIDDEN` refusal shows the
 * server's message (design screen 08): it names the children as they are
 * at the refusal, which the page list may no longer be.
 */
export function accountDeleteConfirmation(
  account: Pick<AccountDto, 'id' | 'firstName' | 'lastName'>,
  accounts: { remove(id: string): Observable<void> },
): ConfirmDialogData {
  return {
    kicker: 'Suppression définitive',
    tone: 'danger',
    title: `Supprimer le compte de ${account.firstName} ${account.lastName} ?`,
    items: [
      {
        text: 'Le compte, ses rôles et ses rattachements d’équipes sont supprimés.',
      },
      { text: 'Ses sessions ouvertes sont révoquées immédiatement.' },
      {
        text: 'Sa fiche joueur du référentiel, si elle existe, est conservée.',
        kept: true,
      },
    ],
    confirmWord: 'SUPPRIMER',
    confirmLabel: 'Supprimer',
    action: () => accounts.remove(account.id),
    failureMessage: (err) => {
      const code = apiErrorCode(err) ?? '';
      return (
        (code === AUTH_ERROR_CODES.SOLE_PARENT_FORBIDDEN
          ? apiErrorMessage(err)
          : FAILURES[code]) ?? 'La suppression a échoué. Réessayez.'
      );
    },
  };
}
