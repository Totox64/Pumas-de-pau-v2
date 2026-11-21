import { Hono, type Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  EVENT_ERROR_CODES,
  clubNow,
  parseAttendanceAnswer,
  parseCoachStatus,
  parseInviteesRequest,
} from '@pumas/shared-contracts';
import type {
  AttendancePersonDto,
  AttendanceResponse,
  EventDto,
} from '@pumas/shared-contracts';
import type { AppEnv, Bindings } from '../bindings';
import { runInBackground } from '../http/background-task';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import { requireAuth } from '../middleware/auth';
import {
  answerRefusal,
  attendanceSubjects,
  buildAttendance,
  buildAttendanceSummary,
  buildTeamPlayers,
  isTeamCoach,
  seesAttendance,
  type StatusRows,
} from '../attendance/attendance-access';
import { AttendanceRepository } from '../attendance/attendance-repository';
import {
  errorKind,
  eventRefs,
  notifyWithdrawal,
} from '../attendance/attendance-notifications';
import type { InviteeRecord } from '../attendance/invitees';
import { setInvitees } from '../attendance/set-invitees';
import { canSee, isEditable } from '../evenements/access';
import { EventRepository } from '../evenements/events';
import { OfficialResponseRepository } from '../evenements/official-responses';
import { resolveAccess, type CallerAccess } from '../evenements/scope';
import { drainOutbox } from '../push/send';
import { EffectiveDiplomas } from '../officials/effective-diplomas';

/**
 * Attendance of an event (spec 2026-11-21, DT-063). Open to every signed-in
 * account: the scope is resolved on every request (DT-006) and names only
 * leave through the pure projections of `attendance-access.ts`. A missing
 * event and an invisible one get the same 404 (no existence oracle); the
 * read also answers 404 to whoever does not have the Présences tab.
 */

interface VisibleEvent {
  readonly event: EventDto;
  readonly access: CallerAccess;
  readonly invitees: InviteeRecord[];
  readonly rows: StatusRows;
}

const notFound = (c: Context<AppEnv>): Response =>
  error(c, 404, EVENT_ERROR_CODES.EVENT_NOT_FOUND, 'Événement introuvable.');

const notInvited = (c: Context<AppEnv>): Response =>
  error(c, 409, EVENT_ERROR_CODES.NOT_INVITED, 'Ce compte n’est pas invité.');

const forbidden = (c: Context<AppEnv>, message: string): Response =>
  error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, message);

async function loadInvitees(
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

/** The event when the caller may see it, with its invitees; else the 404. */
async function loadVisible(
  c: Context<AppEnv>,
): Promise<VisibleEvent | Response> {
  const id = c.req.param('id') ?? '';
  const event = await new EventRepository(c.env.DB).findById(id);
  const access = await resolveAccess(
    c.env.DB,
    c.get('session'),
    EffectiveDiplomas.lazy(c.env.DB),
  );
  if (!event) return notFound(c);
  const mine = (
    await new OfficialResponseRepository(c.env.DB).listForEvent(id)
  ).find((r) => r.user_id === access.userId);
  if (!canSee(access, event, mine)) return notFound(c);
  return { event, access, ...(await loadInvitees(c.env.DB, id)) };
}

/** Reads the attendance back after a write (or for the GET). */
async function respond(
  c: Context<AppEnv>,
  access: CallerAccess,
  event: EventDto,
  nowLocal: string,
): Promise<Response> {
  const { invitees, rows } = await loadInvitees(c.env.DB, event.id);
  const teamPlayers: AttendancePersonDto[] = isTeamCoach(access, event.teamId)
    ? await new AttendanceRepository(c.env.DB).teamPlayers(event.teamId)
    : [];
  const hasStatuses =
    event.invitation.launchedAt !== null &&
    event.startsAt > nowLocal &&
    invitees.some((i) => i.status !== null);
  return c.json<AttendanceResponse>({
    attendance: buildAttendance(access, event, invitees, teamPlayers, nowLocal),
    summary: buildAttendanceSummary(
      access,
      event,
      rows,
      hasStatuses,
      isEditable(access, event),
      nowLocal,
    ),
  });
}

/** Tells the other coaches of the team that a guest withdrew; never rejects. */
async function withdrawal(
  env: Bindings,
  event: EventDto,
  actorId: string,
): Promise<void> {
  try {
    const [ref] = await eventRefs(env.DB, [event]);
    await notifyWithdrawal(env, ref, actorId);
  } catch (cause) {
    console.error('push-desistement: envoi en échec', errorKind(cause));
  }
}

export const attendanceRoute = new Hono<AppEnv>()
  .get('/events/teams/:id/joueurs', requireAuth, async (c) => {
    const teamId = c.req.param('id');
    const access = await resolveAccess(
      c.env.DB,
      c.get('session'),
      EffectiveDiplomas.lazy(c.env.DB),
    );
    const players = buildTeamPlayers(
      access,
      teamId,
      await new AttendanceRepository(c.env.DB).teamPlayers(teamId),
    );
    if (players === null)
      return error(c, 404, EVENT_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    return c.json({ players });
  })
  .get('/events/:id/presences', requireAuth, async (c) => {
    const loaded = await loadVisible(c);
    if (loaded instanceof Response) return loaded;
    const { event, access, rows } = loaded;
    const nowLocal = clubNow();
    const subjects = attendanceSubjects(access, event, rows);
    if (!seesAttendance(access, event, subjects, nowLocal)) return notFound(c);
    return respond(c, access, event, nowLocal);
  })
  // `reponse` and `invites` are registered before `:userId`.
  .put('/events/:id/presences/reponse', requireAuth, async (c) => {
    const loaded = await loadVisible(c);
    if (loaded instanceof Response) return loaded;
    const { event, access, rows } = loaded;
    const input = parseAttendanceAnswer(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Réponse invalide.',
      );
    const nowLocal = clubNow();
    const refusal = answerRefusal(
      event,
      input.userId,
      attendanceSubjects(access, event, rows),
      nowLocal,
    );
    switch (refusal) {
      case 'FORBIDDEN':
        return forbidden(c, 'Vous ne répondez pas pour ce compte.');
      case 'ATTENDANCE_NOT_LAUNCHED':
        return error(
          c,
          409,
          EVENT_ERROR_CODES.ATTENDANCE_NOT_LAUNCHED,
          'L’invitation n’est pas encore envoyée.',
        );
      case 'EVENT_STARTED':
        return error(
          c,
          409,
          EVENT_ERROR_CODES.EVENT_STARTED,
          'L’évènement a commencé.',
        );
      case 'NOT_INVITED':
        return notInvited(c);
    }
    const previous = rows.get(input.userId) ?? null;
    const written = await new AttendanceRepository(c.env.DB).answerAsInvitee(
      event.id,
      input.userId,
      input.status,
    );
    if (!written) return notInvited(c);
    if (previous === 'present' && input.status === 'absent')
      runInBackground(c, withdrawal(c.env, event, access.userId));
    return respond(c, access, event, nowLocal);
  })
  .put('/events/:id/presences/invites', requireAuth, async (c) => {
    const loaded = await loadVisible(c);
    if (loaded instanceof Response) return loaded;
    const { event, access } = loaded;
    if (!isTeamCoach(access, event.teamId))
      return forbidden(c, 'Réservé aux coachs de l’équipe.');
    const input = parseInviteesRequest(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Invités invalides.',
      );
    const nowLocal = clubNow();
    const [ref] = await eventRefs(c.env.DB, [event]);
    const outcome = await setInvitees(
      c.env,
      event,
      ref.teamName,
      input,
      access.userId,
      nowLocal,
    );
    if (outcome === 'invalid')
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Invités hors de l’équipe.',
      );
    runInBackground(c, drainOutbox(c.env));
    const updated = await new EventRepository(c.env.DB).findById(event.id);
    if (!updated) return notFound(c);
    return respond(c, access, updated, nowLocal);
  })
  .put('/events/:id/presences/:userId', requireAuth, async (c) => {
    const loaded = await loadVisible(c);
    if (loaded instanceof Response) return loaded;
    const { event, access, invitees, rows } = loaded;
    if (!isTeamCoach(access, event.teamId))
      return forbidden(c, 'Réservé aux coachs de l’équipe.');
    const input = parseCoachStatus(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'État invalide.',
      );
    const targetId = c.req.param('userId');
    if (!invitees.some((i) => i.userId === targetId)) return notInvited(c);
    const nowLocal = clubNow();
    // A coach who is also a guest answers on his own line as a guest while
    // the event is open to answers: no coach mark, withdrawal notified.
    const asGuest =
      targetId === access.userId &&
      input.status !== null &&
      event.invitation.launchedAt !== null &&
      event.startsAt > nowLocal;
    const previous = rows.get(targetId) ?? null;
    await new AttendanceRepository(c.env.DB).setStatus(
      event.id,
      targetId,
      input.status,
      !asGuest && input.status !== null,
    );
    if (asGuest && previous === 'present' && input.status === 'absent')
      runInBackground(c, withdrawal(c.env, event, access.userId));
    return respond(c, access, event, nowLocal);
  });
