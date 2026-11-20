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

type PersonName = Pick<AccountDto, 'firstName' | 'lastName'>;

/** "A", "A et B", "A, B et C". */
function frenchList(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;
}

/** `SOLE_PARENT_FORBIDDEN` refusal, naming the children without access whose
 * only parent the account is (design screen 08). */
function soleParentMessage(children: readonly PersonName[]): string | null {
  if (children.length === 0) return null;
  const names = frenchList(children.map((c) => `${c.firstName} ${c.lastName}`));
  return children.length === 1
    ? `Seul parent de ${names} (sans accès). Supprimez ${children[0].firstName} ou reliez-lui un autre parent d’abord.`
    : `Seul parent de ${names} (sans accès). Supprimez ces comptes ou reliez-leur un autre parent d’abord.`;
}

/**
 * Permanent deletion of an account, confirmed by typing a word (design
 * screen 04, shared dialog DT-047). The dialog runs the `DELETE` itself and
 * keeps any refusal inline. `soleParentOf`: the accounts without access whose
 * only parent is this account, named when the server refuses the deletion
 * (the server's message when the list knows none).
 */
export function accountDeleteConfirmation(
  account: Pick<AccountDto, 'id' | 'firstName' | 'lastName'>,
  accounts: { remove(id: string): Observable<void> },
  soleParentOf: readonly PersonName[],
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
      // A stale page list names no child: the server's message does.
      return (
        (code === AUTH_ERROR_CODES.SOLE_PARENT_FORBIDDEN
          ? (soleParentMessage(soleParentOf) ?? apiErrorMessage(err))
          : FAILURES[code]) ?? 'La suppression a échoué. Réessayez.'
      );
    },
  };
}
