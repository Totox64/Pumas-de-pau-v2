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
}

/** `teamId` is absent from an « Autre » event. */
interface InvitationState {
  readonly teamId?: string;
  readonly invitation: EventInvitationDto;
}

/** Live team list while in `team` mode and not frozen, else the stored rows. */
export function isInvited(
  event: InvitationState,
  playedTeamIds: ReadonlySet<string>,
  hasRow: boolean,
): boolean {
  const live =
    event.invitation.mode === 'team' && event.invitation.frozenAt === null;
  if (!live) return hasRow;
  return event.teamId !== undefined && playedTeamIds.has(event.teamId);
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
