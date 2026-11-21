import type { EventDto, InviteesRequest } from '@pumas/shared-contracts';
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
 * Once frozen the mode stays as it is and the list is set by hand: `team`
 * then means the current players of the team. The notifications are only
 * enqueued (the caller schedules the drain): never on the response path.
 */
export async function setInvitees(
  env: Bindings,
  event: EventDto,
  teamName: string,
  request: InviteesRequest,
  actorId: string,
  nowLocal: string,
): Promise<'ok' | 'invalid'> {
  const repository = new AttendanceRepository(env.DB);
  const started = event.startsAt <= nowLocal;
  const frozen = event.invitation.frozenAt !== null || started;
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
    { notice: 'convocation', event: ref, inviteeIds: entered },
    { notice: 'retiree', event: ref, inviteeIds: left },
  ];
  await sendAttendanceNotifications(env, deliveries, { actorId });
  return 'ok';
}
