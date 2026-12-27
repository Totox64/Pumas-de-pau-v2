import type {
  InviteesRequest,
  OtherEventDto,
  TeamEventDto,
} from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { AttendanceRepository, dueEventOf } from './attendance-repository';
import {
  eventRefs,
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

/**
 * Same on an « Autre » event, for the players of the teams the caller manages
 * (`'all'`: every team of the event). Guests invited by role are never touched:
 * unselecting a player who is one keeps their answer. The mark is per event, not
 * per team: a player of a team the caller does not manage, whose selection reads
 * it (or any such team once frozen), is never unselected. `'invalid'`: an id is not
 * a player of a managed team (on a frozen list, `'all'` also allows the former
 * players it still holds), or `team` once started.
 */
export async function setOtherInvitees(
  env: Bindings,
  event: OtherEventDto,
  managed: 'all' | ReadonlySet<string>,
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
  const teamIds = event.teams
    .map((team) => team.id)
    .filter((id) => managed === 'all' || managed.has(id));
  const list = async () =>
    (await repository.listInvitees([event.id])).get(event.id) ?? [];
  const othersTeamIds = event.teams
    .filter(
      (team) =>
        !teamIds.includes(team.id) &&
        (frozen || team.inviteesMode === 'selection'),
    )
    .map((team) => team.id);
  const [invitees, players, others] = await Promise.all([
    list(),
    repository.playersOfTeams(teamIds),
    repository.playersOfTeams(othersTeamIds),
  ]);
  const shared = new Set(others.map((p) => p.userId));
  const history =
    frozen && managed === 'all'
      ? invitees.filter((i) => i.asPlayer).map((i) => i.userId)
      : [];
  const scope = [...new Set([...players.map((p) => p.userId), ...history])];
  if (request.inviteeIds.some((id) => !scope.includes(id))) return 'invalid';

  const selected = request.mode === 'team' ? scope : request.inviteeIds;
  await repository.replaceOtherPlayers(event.id, {
    mode: request.mode,
    teamIds,
    selected,
    dropped: scope.filter((id) => !selected.includes(id) && !shared.has(id)),
    frozen,
  });

  if (event.invitation.launchedAt === null || started) return 'ok';
  const { entered, left } = inviteesDiff(
    invitees.map((i) => i.userId),
    (await list()).map((i) => i.userId),
  );
  const [ref] = await eventRefs(env.DB, [dueEventOf(event)]);
  await sendAttendanceNotifications(
    env,
    [
      { notice: 'invitation', event: ref, inviteeIds: entered },
      { notice: 'withdrawn', event: ref, inviteeIds: left },
    ],
    { actorId },
  );
  return 'ok';
}
