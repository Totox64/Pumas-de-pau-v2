import type { AttendanceStatus, EventDto } from '@pumas/shared-contracts';

/** One invitee of an event, as read from the repository. */
export interface InviteeRecord {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly hasAccess: boolean;
  readonly status: AttendanceStatus | null;
  readonly setByCoach: boolean;
}

type InvitationState = Pick<EventDto, 'teamId' | 'invitation'>;

/** Live team list while in `team` mode and not frozen, else the stored rows. */
export function isInvited(
  event: InvitationState,
  playedTeamIds: ReadonlySet<string>,
  hasRow: boolean,
): boolean {
  const live =
    event.invitation.mode === 'team' && event.invitation.frozenAt === null;
  return live ? playedTeamIds.has(event.teamId) : hasRow;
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
