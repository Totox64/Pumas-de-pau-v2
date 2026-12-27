import type { AttendanceStatus, EventDto } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { canSee } from '../evenements/access';
import { EventRepository } from '../evenements/events';
import { OfficialResponseRepository } from '../evenements/official-responses';
import type { CallerAccess } from '../evenements/scope';
import {
  answerRefusal,
  attendanceSubjects,
  type AnswerRefusal,
  type StatusRows,
} from './attendance-access';
import { AttendanceRepository } from './attendance-repository';
import {
  errorKind,
  eventRefs,
  notifyWithdrawal,
} from './attendance-notifications';
import type { InviteeRecord } from './invitees';

/**
 * An invitee's answer to an event (spec 2026-11-21, DT-064), independent of
 * the HTTP context: the authenticated route and the notification answer route
 * apply the same rules from a `CallerAccess` resolved on every request
 * (DT-006). Refusals are returned, each route maps them to its response.
 */

export interface VisibleEvent {
  readonly event: EventDto;
  readonly invitees: InviteeRecord[];
  readonly rows: StatusRows;
}

export type InviteeAnswerOutcome =
  { ok: true; withdrew: boolean } | { ok: false; refusal: AnswerRefusal };

/** The invitees of an event, with their states indexed by account. */
export async function loadInvitees(
  db: D1Database,
  eventId: string,
): Promise<{ invitees: InviteeRecord[]; rows: StatusRows }> {
  const invitees =
    (await new AttendanceRepository(db).listInvitees([eventId])).get(eventId) ??
    [];
  return {
    invitees,
    rows: new Map(invitees.map((i) => [i.userId, i.status])),
  };
}

/** The event when the caller may see it, with its invitees; `null` when missing or invisible. */
export async function loadVisibleEvent(
  db: D1Database,
  access: CallerAccess,
  eventId: string,
): Promise<VisibleEvent | null> {
  const event = await new EventRepository(db).findById(eventId);
  if (!event) return null;
  const mine = (
    await new OfficialResponseRepository(db).listForEvent(eventId)
  ).find((r) => r.user_id === access.userId);
  if (!canSee(access, event, mine)) return null;
  return { event, ...(await loadInvitees(db, eventId)) };
}

/**
 * Writes the answer of `targetId` (the caller or a child without access) as an
 * invitee. `withdrew`: a present invitee became absent.
 */
export async function applyInviteeAnswer(
  db: D1Database,
  access: CallerAccess,
  visible: VisibleEvent,
  targetId: string,
  status: AttendanceStatus,
  nowLocal: string,
): Promise<InviteeAnswerOutcome> {
  const { event, rows } = visible;
  const refusal = answerRefusal(
    event,
    targetId,
    attendanceSubjects(access, event, rows),
    nowLocal,
  );
  if (refusal !== null) return { ok: false, refusal };
  const previous = rows.get(targetId) ?? null;
  const written = await new AttendanceRepository(db).answerAsInvitee(
    event.id,
    targetId,
    status,
    event.type === 'autre',
  );
  if (!written) return { ok: false, refusal: 'NOT_INVITED' };
  return { ok: true, withdrew: previous === 'present' && status === 'absent' };
}

/** Tells the other coaches of the team that a guest withdrew; never rejects. */
export async function notifyWithdrawalOfEvent(
  env: Bindings,
  event: EventDto,
  actorId: string,
): Promise<void> {
  // No team, so no coach to tell.
  if (event.type === 'autre') return;
  try {
    const [ref] = await eventRefs(env.DB, [event]);
    await notifyWithdrawal(env, ref, actorId);
  } catch (cause) {
    console.error('push-desistement: envoi en échec', errorKind(cause));
  }
}
