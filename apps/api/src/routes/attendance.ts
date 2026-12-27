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
import type { AppEnv } from '../bindings';
import { runInBackground } from '../http/background-task';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import { requireAuth } from '../middleware/auth';
import {
  attendanceSubjects,
  buildAttendance,
  buildAttendanceSummary,
  buildTeamPlayers,
  seesAttendance,
  type AnswerRefusal,
} from '../attendance/attendance-access';
import { AttendanceRepository } from '../attendance/attendance-repository';
import { eventRefs } from '../attendance/attendance-notifications';
import {
  applyInviteeAnswer,
  loadInvitees,
  loadVisibleEvent,
  notifyWithdrawalOfEvent,
  type VisibleEvent,
} from '../attendance/invitee-answer';
import { setInvitees } from '../attendance/set-invitees';
import { isEditable } from '../evenements/access';
import { EventRepository } from '../evenements/events';
import {
  coachedTeamEvent,
  resolveAccess,
  type CallerAccess,
} from '../evenements/scope';
import { drainOutbox } from '../push/send';
import { EffectiveDiplomas } from '../officials/effective-diplomas';

/**
 * Attendance of an event (spec 2026-11-21, DT-064). Open to every signed-in
 * account: the scope is resolved on every request (DT-006) and names only
 * leave through the pure projections of `attendance-access.ts`. A missing
 * event and an invisible one get the same 404 (no existence oracle); the
 * read also answers 404 to whoever does not have the Présences tab.
 */

const notFound = (c: Context<AppEnv>): Response =>
  error(c, 404, EVENT_ERROR_CODES.EVENT_NOT_FOUND, 'Évènement introuvable.');

const notInvited = (c: Context<AppEnv>): Response =>
  error(c, 409, EVENT_ERROR_CODES.NOT_INVITED, 'Ce compte n’est pas invité.');

const forbidden = (c: Context<AppEnv>, message: string): Response =>
  error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, message);

/** The response to a refused invitee answer (spec order, `answerRefusal`). */
function answerRefused(c: Context<AppEnv>, refusal: AnswerRefusal): Response {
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
}

/** The caller's access and the event when they may see it; else the 404. */
async function loadVisible(
  c: Context<AppEnv>,
): Promise<(VisibleEvent & { access: CallerAccess }) | Response> {
  const access = await resolveAccess(
    c.env.DB,
    c.get('session'),
    EffectiveDiplomas.lazy(c.env.DB),
  );
  const visible = await loadVisibleEvent(
    c.env.DB,
    access,
    c.req.param('id') ?? '',
  );
  if (!visible) return notFound(c);
  return { access, ...visible };
}

/** Reads the attendance back after a write (or for the GET). */
async function respond(
  c: Context<AppEnv>,
  access: CallerAccess,
  event: EventDto,
  nowLocal: string,
): Promise<Response> {
  const { invitees, rows } = await loadInvitees(c.env.DB, event.id);
  const coached = coachedTeamEvent(access, event);
  const teamPlayers: AttendancePersonDto[] = coached
    ? await new AttendanceRepository(c.env.DB).teamPlayers(coached.teamId)
    : [];
  const hasStatuses =
    event.invitation.launchedAt !== null &&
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
    const { event, access } = loaded;
    const input = parseAttendanceAnswer(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Réponse invalide.',
      );
    const nowLocal = clubNow();
    const outcome = await applyInviteeAnswer(
      c.env.DB,
      access,
      loaded,
      input.userId,
      input.status,
      nowLocal,
    );
    if (!outcome.ok) return answerRefused(c, outcome.refusal);
    if (outcome.withdrew)
      runInBackground(c, notifyWithdrawalOfEvent(c.env, event, access.userId));
    return respond(c, access, event, nowLocal);
  })
  .put('/events/:id/presences/invites', requireAuth, async (c) => {
    const loaded = await loadVisible(c);
    if (loaded instanceof Response) return loaded;
    const { event, access } = loaded;
    const coached = coachedTeamEvent(access, event);
    if (!coached) return forbidden(c, 'Réservé aux coachs de l’équipe.');
    const input = parseInviteesRequest(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Invités invalides.',
      );
    const nowLocal = clubNow();
    const [ref] = await eventRefs(c.env.DB, [coached]);
    const outcome = await setInvitees(
      c.env,
      coached,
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
    if (!coachedTeamEvent(access, event))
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
      runInBackground(c, notifyWithdrawalOfEvent(c.env, event, access.userId));
    return respond(c, access, event, nowLocal);
  });
