import {
  INVITEES_MODES,
  MAX_INVITEES,
  inviteAt,
  reminderAt,
  validLeadDays,
  type EventDto,
  type EventInvitationDto,
  type InviteesMode,
  type ResponsesChoice,
} from '@pumas/shared-contracts';

/** Invitation fields of an event body (create or update). */
export interface InvitationInput {
  readonly leadDays: number | undefined;
  readonly mode: InviteesMode | undefined;
  readonly inviteeIds: readonly string[];
  readonly responses: ResponsesChoice;
}

type Schedule = Pick<
  EventDto,
  'startsAt' | 'endsAt' | 'meetingAt' | 'location'
>;

/** `null` = invalid. Absent fields stay `undefined`; `responses` defaults to `'keep'`. */
export function parseInvitationInput(body: unknown): InvitationInput | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  let leadDays: number | undefined;
  if (b['inviteLeadDays'] !== undefined) {
    const valid = validLeadDays(b['inviteLeadDays']);
    if (valid === null) return null;
    leadDays = valid;
  }
  let mode: InviteesMode | undefined;
  if (b['inviteesMode'] !== undefined) {
    mode = INVITEES_MODES.find((m) => m === b['inviteesMode']);
    if (mode === undefined) return null;
  }
  let inviteeIds: readonly string[] = [];
  if (b['inviteeIds'] !== undefined) {
    const ids = b['inviteeIds'];
    if (
      !Array.isArray(ids) ||
      !ids.every((id) => typeof id === 'string' && id !== '')
    )
      return null;
    inviteeIds = [...new Set(ids as string[])];
    if (inviteeIds.length > MAX_INVITEES) return null;
  }
  const responses = b['responses'] ?? 'keep';
  if (responses !== 'keep' && responses !== 'reset') return null;
  return { leadDays, mode, inviteeIds, responses };
}

/**
 * Sent instant of a rescheduled reminder: when the invitees are told of the
 * change (« modifié », at `notifiedAt`) and the new reminder is already due,
 * that notice stands for it; else `null` (not sent).
 */
export function settledReminder(
  nextReminder: string | null,
  notifiedAt: string | null,
): string | null {
  return notifiedAt !== null &&
    nextReminder !== null &&
    nextReminder <= notifiedAt
    ? notifiedAt
    : null;
}

/**
 * Columns to write on an update: lead days and `inviteAt` frozen once
 * launched, `reminderAt` recomputed while not sent (and settled when already
 * due at `notifiedAt`, see `settledReminder`), team change = mode `team` and
 * `frozenAt` null. A frozen event never launched whose new start is ahead of
 * `nowLocal` (a past date corrected) is unfrozen: its list follows the team
 * again. A launched one stays frozen: its invitees were convened.
 */
export function nextInvitation(
  current: EventInvitationDto,
  startsAt: string,
  leadDays: number | undefined,
  {
    teamChanged,
    notifiedAt = null,
    nowLocal = null,
  }: {
    readonly teamChanged: boolean;
    readonly notifiedAt?: string | null;
    readonly nowLocal?: string | null;
  },
): Pick<
  EventInvitationDto,
  | 'leadDays'
  | 'inviteAt'
  | 'reminderAt'
  | 'reminderSentAt'
  | 'mode'
  | 'frozenAt'
> {
  const launched = current.launchedAt !== null;
  const lead = launched ? current.leadDays : (leadDays ?? current.leadDays);
  let nextReminder = current.reminderAt;
  let reminderSentAt = current.reminderSentAt;
  if (current.reminderSentAt === null) {
    nextReminder =
      current.launchedAt === null
        ? null
        : reminderAt(current.launchedAt, startsAt);
    reminderSentAt = settledReminder(nextReminder, notifiedAt);
  }
  return {
    leadDays: lead,
    inviteAt: launched ? current.inviteAt : inviteAt(startsAt, lead),
    reminderAt: nextReminder,
    reminderSentAt,
    mode: teamChanged ? 'team' : current.mode,
    frozenAt:
      teamChanged || (!launched && nowLocal !== null && startsAt > nowLocal)
        ? null
        : current.frozenAt,
  };
}

/** Whether a change touches what an invitee has to know (start, end, meeting, place). */
export function scheduleChanged(before: Schedule, after: Schedule): boolean {
  return (
    before.startsAt !== after.startsAt ||
    before.endsAt !== after.endsAt ||
    before.meetingAt !== after.meetingAt ||
    before.location !== after.location
  );
}

/** Launched and not started: the only state in which invitees are notified. */
export function isNotifiable(
  event: Pick<EventDto, 'startsAt' | 'invitation'>,
  nowLocal: string,
): boolean {
  return event.invitation.launchedAt !== null && event.startsAt > nowLocal;
}
