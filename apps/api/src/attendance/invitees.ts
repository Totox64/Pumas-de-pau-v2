import type {
  AttendanceStatus,
  EventInvitationDto,
} from '@pumas/shared-contracts';

/** One invitee of an event, as read from the repository. */
export interface InviteeRecord {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly hasAccess: boolean;
  readonly status: AttendanceStatus | null;
  readonly setByCoach: boolean;
  /** « Autre » events only: invited as a player, not by role alone. */
  readonly asPlayer?: boolean;
}

/** `teamId` is absent from an « Autre » event. */
interface InvitationState {
  readonly teamId?: string;
  readonly invitation: EventInvitationDto;
}

/**
 * Live team list while in `team` mode and not frozen, else the stored rows. For
 * an « Autre » event, `hasRow` says the account is in its list of invitees,
 * computed by the repository.
 */
export function isInvited(
  event: InvitationState,
  playedTeamIds: ReadonlySet<string>,
  hasRow: boolean,
): boolean {
  const { teamId, invitation } = event;
  const live =
    teamId !== undefined &&
    invitation.mode === 'team' &&
    invitation.frozenAt === null;
  return live ? playedTeamIds.has(teamId) : hasRow;
}

/** Who entered and who left between two lists of user ids. */
export function inviteesDiff(
  before: readonly string[],
  after: readonly string[],
): { entered: string[]; left: string[] } {
  const was = new Set(before);
  const is = new Set(after);
  return {
    entered: [...is].filter((id) => !was.has(id)),
    left: [...was].filter((id) => !is.has(id)),
  };
}
