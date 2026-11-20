import { AUTH_ERROR_CODES, type ChildDto } from '@pumas/shared-contracts';
import { tap } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import type { ChildrenService } from '../../core/profile/children.service';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import { lastBureauAdminReason, staleChildOf } from './child-feedback';

/**
 * Refusal message of a confirmation; `null` on a stale state (the child is
 * no longer linked, or its access changed meanwhile): the confirmation
 * closes and the child dialog, which watches the request, closes in turn.
 */
function refusal(
  child: ChildDto,
  fallback: string,
): (err: unknown) => string | null {
  return (err) => {
    if (staleChildOf(err)) return null;
    switch (apiErrorCode(err)) {
      case AUTH_ERROR_CODES.INVALID_CURRENT_PASSWORD:
        return 'Mot de passe actuel incorrect.';
      case AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN:
        return lastBureauAdminReason(child);
      default:
        return fallback;
    }
  };
}

/**
 * Permanent deletion of a child's account by their parent, confirmed by
 * typing a word (design screen 05, shared dialog DT-047).
 */
export function childDeleteConfirmation(
  child: ChildDto,
  children: Pick<ChildrenService, 'remove'>,
): ConfirmDialogData {
  return {
    kicker: 'Suppression définitive',
    tone: 'danger',
    title: `Supprimer le compte de ${child.firstName} ${child.lastName} ?`,
    items: [
      {
        text: 'Le compte, ses rôles, ses rattachements d’équipes et ses liens avec ses parents sont supprimés.',
      },
      { text: 'Ses sessions ouvertes sont révoquées immédiatement.' },
      {
        text: 'Sa fiche joueur du référentiel, si elle existe, est conservée.',
        kept: true,
      },
    ],
    confirmWord: 'SUPPRIMER',
    confirmLabel: 'Supprimer',
    action: () => children.remove(child.id),
    failureMessage: refusal(child, 'La suppression a échoué. Réessayez.'),
  };
}

/**
 * Removal of a child's login, confirmed with the parent's current password
 * (design screen 04). `onRemoved` receives the child without access.
 */
export function childAccessRemovalConfirmation(
  child: ChildDto,
  children: Pick<ChildrenService, 'removeAccess'>,
  onRemoved: (child: ChildDto) => void,
): ConfirmDialogData {
  return {
    kicker: 'Retrait de l’accès',
    tone: 'danger',
    title: `Retirer l’accès de ${child.firstName} ?`,
    items: [
      { text: `${child.firstName} ne peut plus se connecter.` },
      { text: 'Son compte est conservé.', kept: true },
    ],
    passwordLabel: 'Votre mot de passe actuel',
    confirmLabel: 'Retirer l’accès',
    action: (currentPassword) =>
      children
        .removeAccess(child.id, { currentPassword })
        .pipe(tap((updated) => onRemoved(updated))),
    failureMessage: refusal(
      child,
      'Le retrait de l’accès a échoué. Réessayez.',
    ),
  };
}
