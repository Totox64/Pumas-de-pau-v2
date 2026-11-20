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
 * to the parent, its access was changed meanwhile (by the other parent), or
 * it became an adult (birthday, or birth date corrected by the board), whose
 * identity the parent no longer edits.
 */
export type StaleChild = 'unlinked' | 'accessChanged' | 'becameAdult';

const STALE_MESSAGES: Readonly<
  Record<StaleChild, (child: Pick<ChildDto, 'firstName'>) => string>
> = {
  unlinked: () => 'Ce compte n’est plus relié au vôtre.',
  accessChanged: (child) =>
    `L’accès de ${child.firstName} a changé entre-temps.`,
  becameAdult: (child) => `${child.firstName} a atteint la majorité.`,
};

/** The stale state an API refusal reveals, `null` for any other refusal. */
export function staleChildOf(err: unknown): StaleChild | null {
  switch (apiErrorCode(err)) {
    case AUTH_ERROR_CODES.USER_NOT_FOUND:
      return 'unlinked';
    case AUTH_ERROR_CODES.ACCESS_ALREADY_GIVEN:
    case AUTH_ERROR_CODES.ACCOUNT_WITHOUT_ACCESS:
      return 'accessChanged';
    case AUTH_ERROR_CODES.CHILD_IS_ADULT:
      return 'becameAdult';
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
    message: STALE_MESSAGES[reason](child),
    closable: true,
    duration: 8000,
  });
}
