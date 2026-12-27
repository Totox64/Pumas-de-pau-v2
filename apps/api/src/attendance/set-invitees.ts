import type { InviteesRequest, TeamEventDto } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { AttendanceRepository } from './attendance-repository';
import {
  sendAttendanceNotifications,
  type AttendanceDelivery,
  type EventRef,
} from './attendance-notifications';
import { freezeEvents } from './attendance-schedule';
import { inviteesDiff } from './invitees';

/**
 * Applies a mode or a selection to one event and, when it is notifiable
 * (launched and not started), convenes the players who enter and tells those
 * who leave. `'invalid'`: an id is neither a player of the team nor a current
 * invitee. Freezes the event first when it has started and is not frozen yet.
 *
 * Once started (frozen or about to be) the list is only edited by hand, as a
 * selection: `team` is `'invalid'` there, checked before any write, so that
 * the history never follows the team after the fact. The notifications are
 * only enqueued (the caller schedules the drain): never on the response path.
 */
export async function setInvitees(
  env: Bindings,
  event: TeamEventDto,
  teamName: string,
  request: InviteesRequest,
  actorId: string,
  nowLocal: string,
): Promise<'ok' | 'invalid'> {
  const repository = new AttendanceRepository(env.DB);
  const started = event.startsAt <= nowLocal;
  const frozen = event.invitation.frozenAt !== null || started;
  if (frozen && request.mode === 'team') return 'invalid';
  if (event.invitation.frozenAt === null && started) {
    await freezeEvents(env.DB, [event.id], nowLocal);
  }
  const [lists, players] = await Promise.all([
    repository.listInvitees([event.id]),
    repository.teamPlayers(event.teamId),
  ]);
  const before = (lists.get(event.id) ?? []).map((i) => i.userId);
  const playerIds = players.map((p) => p.userId);
  const allowed = new Set([...playerIds, ...before]);
  if (request.inviteeIds.some((id) => !allowed.has(id))) return 'invalid';

  const after = request.mode === 'team' ? playerIds : request.inviteeIds;
  await repository.replaceInvitees(event.id, request.mode, after, frozen);

  const notifiable = event.invitation.launchedAt !== null && !started;
  if (!notifiable) return 'ok';
  const { entered, left } = inviteesDiff(before, after);
  const ref: EventRef = {
    id: event.id,
    teamId: event.teamId,
    type: event.type,
    teamName,
    startsAt: event.startsAt,
  };
  const deliveries: AttendanceDelivery[] = [
    { notice: 'invitation', event: ref, inviteeIds: entered },
    { notice: 'withdrawn', event: ref, inviteeIds: left },
  ];
  await sendAttendanceNotifications(env, deliveries, { actorId });
  return 'ok';
}
