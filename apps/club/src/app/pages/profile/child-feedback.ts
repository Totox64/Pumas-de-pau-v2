import { AUTH_ERROR_CODES, type ChildDto } from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';
import type { SnackService } from '../../shared/snack-bar/snack.service';

/** Why the last `bureau-admin` with access can neither lose access nor be deleted. */
export function lastBureauAdminReason(
  child: Pick<ChildDto, 'firstName'>,
): string {
  return `${child.firstName} est le dernier bureau admin du club.`;
}

/**
 * Why a child dialog closes on a stale state: the child is no longer linked
 * to the parent, or its access was changed meanwhile (by the other parent).
 */
export type StaleChild = 'unlinked' | 'accessChanged';

/** The stale state an API refusal reveals, `null` for any other refusal. */
export function staleChildOf(err: unknown): StaleChild | null {
  switch (apiErrorCode(err)) {
    case AUTH_ERROR_CODES.USER_NOT_FOUND:
      return 'unlinked';
    case AUTH_ERROR_CODES.ACCESS_ALREADY_GIVEN:
    case AUTH_ERROR_CODES.ACCOUNT_WITHOUT_ACCESS:
      return 'accessChanged';
    default:
      return null;
  }
}

/** Error snack of a child dialog closed on a stale state; the list reloads. */
export function showStaleChild(
  snack: SnackService,
  child: Pick<ChildDto, 'firstName'>,
  reason: StaleChild,
): void {
  snack.show({
    kind: 'error',
    message:
      reason === 'unlinked'
        ? 'Ce compte n’est plus relié au vôtre.'
        : `L’accès de ${child.firstName} a changé entre-temps.`,
    closable: true,
    duration: 8000,
  });
}
