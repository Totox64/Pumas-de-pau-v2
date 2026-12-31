import { Hono, type Context } from 'hono';
import {
  AUTH_ERROR_CODES,
  EMPTY_REQUIREMENT,
  EVENT_ERROR_CODES,
  EVENT_TEXT_MAX,
  EVENT_WINDOW_MAX_DAYS,
  INVITABLE_ROLES,
  INVITE_LEAD_DAYS,
  validSeriesLeadDays,
  OFFICIAL_POSTS,
  checkEventTimes,
  clubNow,
  eventTeamIds,
  isEventType,
  parseLockRequest,
  parseOfficialsRequirementInput,
  parseRequirement,
  parseResponse,
  reminderAt,
  requiresOfficials,
  OFFICIALS_LEAD_DAYS,
  seriesOccurrences,
  seriesUntilMax,
  validLocalDate,
  validLocalDateTime,
  validOfficialsLeadDays,
  windowDays,
} from '@pumas/shared-contracts';
import type {
  AttendanceStatus,
  EventDto,
  EventInput,
  EventListItemDto,
  EventTeamDto,
  EventsQuery,
  InvitableRole,
  InviteesRequest,
  MatchEventDto,
  OfficialsRequirement,
  OtherEventDto,
  OtherEventInput,
  SeriesOccurrence,
  TeamDto,
  TeamEventDto,
  TrainingEventInput,
} from '@pumas/shared-contracts';
import type { AppEnv, Bindings } from '../bindings';
import { runInBackground } from '../http/background-task';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { requireAuth } from '../middleware/auth';
import { UserRepository } from '../auth/users';
import {
  buildDetail,
  buildSummary,
  canSee,
  eventForReader,
  indexOfficials,
  isEditable,
  isRetainable,
  reachesOfficials,
  seesOfficials,
  type OfficialsIndex,
} from '../evenements/access';
import { openIfDue } from '../evenements/officials-opening';
import { buildAttendanceSummary } from '../attendance/attendance-access';
import {
  errorKind,
  eventRefs,
  sendAttendanceNotifications,
  type AttendanceDelivery,
  type EventRef,
} from '../attendance/attendance-notifications';
import {
  AttendanceRepository,
  dueEventOf,
} from '../attendance/attendance-repository';
import {
  runAttendancePass,
  remindersStatement,
  freezeEvents,
} from '../attendance/attendance-schedule';
import {
  isNotifiable,
  parseInvitationInput,
  scheduleChanged,
  settledReminder,
} from '../attendance/event-attendance';
import { inviteesDiff } from '../attendance/invitees';
import { setInvitees, setOtherInvitees } from '../attendance/set-invitees';
import { EventRepository, type MatchOfficialsSeed } from '../evenements/events';
import { notifyEligibleOfficialsOfOpenMatch } from '../evenements/match-open-notification';
import {
  applyOfficialAnswer,
  type OfficialAnswerRefusal,
} from '../evenements/official-answer';
import {
  OfficialResponseRepository,
  isStaleSelection,
} from '../evenements/official-responses';
import { notifyOfficialsAdminsOfPendingMatch } from '../evenements/pending-match-notification';
import {
  inScope,
  isTeamCoach,
  relatedTeamIds,
  resolveAccess,
  type CallerAccess,
  holdsRole,
} from '../evenements/scope';
import {
  EffectiveDiplomas,
  type EffectiveDiplomasLoader,
} from '../officials/effective-diplomas';
import { drainOutbox } from '../push/send';
import { TeamRepository } from '../referentiel/teams';

/**
 * Sports events (spec 2026-09-21; officials requirement, spec 2026-09-22;
 * facets validated by role, spec 2026-10-11 / DT-042; attendance, spec
 * 2026-11-21 / DT-064). Routes are open to **every signed-in account**, with
 * or without a role (independent roles, DT-032, DF-013; a parent reads the
 * events of their player child); the union of scopes is resolved on every
 * request by `resolveAccess` (`scope.ts`, on the effective diplomas of
 * `officials/effective-diplomas.ts`) and enforced **server side** (DT-006)
 * through the pure projections of `access.ts` and `attendance-access.ts`.
 *
 * Attendance side effects of the writes: the invitees are read before the
 * write when the event is notifiable (launched, start upcoming once written).
 * After a creation or an update, the attendance pass runs (launch of what is
 * due, freeze of what has started) and sends the route's notices with its own
 * in a single delivery (one notification per recipient), then the outbox is
 * drained once; a deletion sends its cancellation notices directly and drains
 * the outbox only when some were enqueued.
 */

/**
 * The caller's access, and a memoized loader of the effective diplomas: they
 * are read at most once per request, only when the caller is an `officiel` or
 * the route needs the club officials.
 */
async function resolveRequest(
  c: Context<AppEnv>,
): Promise<{ access: CallerAccess; effective: EffectiveDiplomasLoader }> {
  const effective = EffectiveDiplomas.lazy(c.env.DB);
  return {
    access: await resolveAccess(c.env.DB, c.get('session'), effective),
    effective,
  };
}

/** Club officials (`officiel` accounts + effective diplomas), indexed by id — loaded once per request. */
async function loadOfficials(
  db: D1Database,
  loadEffective: EffectiveDiplomasLoader,
): Promise<OfficialsIndex> {
  const [accounts, effective] = await Promise.all([
    new UserRepository(db).listOfficials(),
    loadEffective(),
  ]);
  return indexOfficials(
    accounts.map((u) => ({
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      diplomas: effective.codes(u.diplomas),
    })),
  );
}

/** An officiel / officiel-admin account sees every club team (names are not personal data). */
function seesAllTeams(access: CallerAccess): boolean {
  return access.officialsAdmin || access.official !== null;
}

/** A role of the caller, or of a child they answer for, invites to an event. */
async function invitedByRole(
  db: D1Database,
  access: CallerAccess,
): Promise<boolean> {
  const roles = INVITABLE_ROLES.filter(
    (role) =>
      holdsRole(access, role) ||
      access.children.some((child) => child.invitableRoles?.includes(role)),
  );
  if (roles.length === 0) return false;
  const row = await db
    .prepare(
      `SELECT 1 FROM event_roles WHERE role IN (${roles.map(() => '?').join(', ')}) LIMIT 1`,
    )
    .bind(...roles)
    .first();
  return row !== null;
}

const NOT_A_MATCH_MESSAGE = 'Seul un match porte des officiels.';
const OFFICIALS_LEAD_DAYS_MESSAGE = `Le délai d’ouverture va de ${OFFICIALS_LEAD_DAYS.min} à ${OFFICIALS_LEAD_DAYS.max} jours.`;

/** A lead given in a body but neither « at once » (`0`) nor within the bounds. */
function hasInvalidOfficialsLeadDays(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const days = (body as Record<string, unknown>)['officialsLeadDays'];
  return days !== undefined && validOfficialsLeadDays(days) === null;
}

/** The response to a refused official answer, in the order of the checks. */
function officialAnswerRefused(
  c: Context<AppEnv>,
  refusal: OfficialAnswerRefusal,
): Response {
  switch (refusal) {
    case 'FORBIDDEN':
      return error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Rôle officiel requis.');
    case 'EVENT_NOT_FOUND':
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    case 'NOT_A_MATCH':
      return error(c, 400, EVENT_ERROR_CODES.NOT_A_MATCH, NOT_A_MATCH_MESSAGE);
    case 'OFFICIALS_NOT_VALIDATED':
      return error(
        c,
        409,
        EVENT_ERROR_CODES.OFFICIALS_NOT_VALIDATED,
        'Le besoin en officiels n’est pas encore validé.',
      );
    case 'OFFICIALS_NOT_OPEN':
      return error(
        c,
        409,
        EVENT_ERROR_CODES.OFFICIALS_NOT_OPEN,
        'Les réponses ne sont pas encore ouvertes pour ce match.',
      );
    case 'VALIDATION_ERROR':
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Réponse invalide.',
      );
    case 'MATCH_LOCKED':
      return error(
        c,
        409,
        EVENT_ERROR_CODES.MATCH_LOCKED,
        'La liste des officiels est arrêtée.',
      );
    case 'MATCH_STARTED':
      return error(
        c,
        409,
        EVENT_ERROR_CODES.MATCH_STARTED,
        'Le match a commencé.',
      );
    case 'NOT_ELIGIBLE':
      return error(
        c,
        403,
        EVENT_ERROR_CODES.NOT_ELIGIBLE,
        'Vos diplômes ne vous rendent pas éligible sur ce poste.',
      );
  }
}

/** Proposal for a non-owner creator: the team default, else 0 × 0 (facet pending). */
function teamProposal(team: TeamDto): OfficialsRequirement {
  return team.officialDefaults ?? EMPTY_REQUIREMENT;
}

const NO_ROWS: ReadonlyMap<string, AttendanceStatus | null> = new Map();

/** The caller and the children they may answer for: whose states the summary reads. */
function subjectIds(access: CallerAccess): string[] {
  return [access.userId, ...access.children.map((child) => child.id)];
}

function hasEditableScope(access: CallerAccess): boolean {
  return access.teamScope === 'all' || access.teamScope.size > 0;
}

/** The invitees part of a body; `null` without `inviteesMode` (kept as is). */
function inviteesRequest(input: EventInput): InviteesRequest | null {
  if (input.inviteesMode === undefined) return null;
  return {
    mode: input.inviteesMode,
    inviteeIds:
      input.inviteesMode === 'selection' ? (input.inviteeIds ?? []) : [],
  };
}

/**
 * Refusal of the invitees part of a body: only a coach of the team chooses
 * the mode (a `bureau-admin` edits every team without coaching it), and a
 * selection names players of the team. `null` when accepted.
 */
async function refuseInvitees(
  c: Context<AppEnv>,
  access: CallerAccess,
  teamId: string,
  request: InviteesRequest | null,
): Promise<Response | null> {
  if (request === null) return null;
  if (!isTeamCoach(access, teamId)) return notTeamCoach(c);
  if (request.inviteeIds.length === 0) return null;
  const players = await new AttendanceRepository(c.env.DB).teamPlayers(teamId);
  const allowed = new Set(players.map((p) => p.userId));
  return request.inviteeIds.every((id) => allowed.has(id))
    ? null
    : invalidInvitees(c);
}

const notTeamCoach = (c: Context<AppEnv>): Response =>
  error(c, 403, AUTH_ERROR_CODES.FORBIDDEN, 'Réservé aux coachs de l’équipe.');

const invalidInvitees = (c: Context<AppEnv>): Response =>
  error(
    c,
    400,
    EVENT_ERROR_CODES.VALIDATION_ERROR,
    'Invités hors de l’équipe.',
  );

/** User ids of the invitees of each event. */
async function inviteeIdsOf(
  db: D1Database,
  eventIds: readonly string[],
): Promise<Map<string, string[]>> {
  const lists = await new AttendanceRepository(db).listInvitees(eventIds);
  return new Map(
    [...lists].map(([id, invitees]) => [id, invitees.map((i) => i.userId)]),
  );
}

/**
 * Invitees of an event read before its write. A frozen list may still hold
 * accounts that have left the team since (history): only current players
 * are told of what becomes of the event.
 */
async function currentInviteeIds(
  db: D1Database,
  event: EventDto,
): Promise<string[]> {
  const invitees = (await inviteeIdsOf(db, [event.id])).get(event.id) ?? [];
  if (event.invitation.frozenAt === null) return invitees;
  const repository = new AttendanceRepository(db);
  const [players, holders] = await Promise.all([
    repository.playersOfTeams(eventTeamIds(event)),
    repository.invitedRolesHeld(event.id),
  ]);
  const current = new Set([...players.map((p) => p.userId), ...holders.keys()]);
  return invitees.filter((id) => current.has(id));
}

/**
 * `rows` with, for the « Autre » events among `events`, the states of the
 * `subjects` who are guests: there, a row alone does not invite.
 */
async function withOtherGuestRows(
  db: D1Database,
  events: readonly EventDto[],
  subjects: readonly string[],
  rows: ReadonlyMap<string, ReadonlyMap<string, AttendanceStatus | null>>,
): Promise<ReadonlyMap<string, ReadonlyMap<string, AttendanceStatus | null>>> {
  const ids = events.filter((e) => e.type === 'autre').map((e) => e.id);
  if (ids.length === 0) return rows;
  const guests = await new AttendanceRepository(db).otherGuestRows(
    ids,
    subjects,
  );
  const merged = new Map(rows);
  for (const id of ids) merged.set(id, guests.get(id) ?? new Map());
  return merged;
}

/** The invitees of an « Autre » selection are players of its teams. */
async function arePlayersOf(
  db: D1Database,
  teamIds: readonly string[],
  userIds: readonly string[],
): Promise<boolean> {
  if (userIds.length === 0) return true;
  const repository = new AttendanceRepository(db);
  const teams = await Promise.all(
    teamIds.map((id) => repository.teamPlayers(id)),
  );
  const players = new Set(teams.flat().map((p) => p.userId));
  return userIds.every((id) => players.has(id));
}

/**
 * Creation of an « Autre » event: the board invites any team and any role, a
 * coach only the teams they coach. Whoever may create it chooses its invitees.
 */
async function createOtherEvent(
  c: Context<AppEnv>,
  access: CallerAccess,
  input: OtherEventInput,
): Promise<Response> {
  const refused = await refuseOtherTargets(c, access, input);
  if (refused) return refused;
  const invitees = inviteesRequest(input);
  if (
    invitees &&
    !(await arePlayersOf(c.env.DB, input.teamIds, invitees.inviteeIds))
  )
    return invalidInvitees(c);
  const event = await new EventRepository(c.env.DB).create(input, null, {
    leadDays: input.inviteLeadDays ?? INVITE_LEAD_DAYS.default,
    mode: invitees?.mode ?? 'team',
    inviteeIds: invitees?.inviteeIds ?? [],
  });
  runInBackground(
    c,
    settleAttendance(c.env, access.userId, { eventIds: [event.id] }),
  );
  return c.json({ event }, 201);
}

/**
 * Refusal of the teams and roles of an « Autre » body: roles are the board's,
 * teams must exist within the caller's scope. `null` when accepted.
 */
async function refuseOtherTargets(
  c: Context<AppEnv>,
  access: CallerAccess,
  input: OtherEventInput,
): Promise<Response | null> {
  if (input.roles.length > 0 && access.teamScope !== 'all')
    return error(
      c,
      403,
      AUTH_ERROR_CODES.FORBIDDEN,
      'Seul le bureau invite des rôles.',
    );
  if (!input.teamIds.every((id) => inScope(access.teamScope, id)))
    return error(
      c,
      403,
      EVENT_ERROR_CODES.TEAM_FORBIDDEN,
      'Équipe hors de votre périmètre.',
    );
  const teams = await new TeamRepository(c.env.DB).list();
  if (!input.teamIds.every((id) => teams.some((t) => t.id === id)))
    return error(c, 404, EVENT_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
  return null;
}

/** Events a route wrote: these ids, or the sessions of a series from a date on. */
type WrittenEvents =
  | { readonly eventIds: readonly string[] }
  | { readonly seriesId: string; readonly fromDate: string };

/**
 * Background part of an event write: runs the attendance pass (launches what
 * is due, freezes what has started), which sends the route's notices with its
 * own (one notification per recipient), then drains the outbox once, notices
 * of `setInvitees` included. The actor is spared the notices of the `written`
 * events (and of the route's) only. Never rejects.
 */
async function settleAttendance(
  env: Bindings,
  actorId: string,
  written: WrittenEvents,
  deliveries: readonly AttendanceDelivery[] = [],
): Promise<void> {
  let eventIds: readonly string[] = [];
  try {
    eventIds =
      'eventIds' in written
        ? written.eventIds
        : await new EventRepository(env.DB).seriesSessionIds(
            written.seriesId,
            written.fromDate,
          );
  } catch (cause) {
    console.error(
      'passe-presences: séances écrites illisibles',
      errorKind(cause),
    );
  }
  await runAttendancePass(env, {
    actor: {
      id: actorId,
      eventIds: new Set([...eventIds, ...deliveries.map((d) => d.event.id)]),
    },
    deliveries,
  });
  await drainOutbox(env);
}

/** The reference of an « Autre » event as it was loaded. */
function otherRef(event: OtherEventDto): EventRef {
  return {
    id: event.id,
    teamId: null,
    type: event.type,
    teamName: event.teams.map((team) => team.name).join(', '),
    startsAt: event.startsAt,
  };
}

/**
 * Notices of a single event update, from the invitees read before the write
 * (`before`) and, on a team change, after it (`after`): the former invitees
 * are told they are no longer convened (with the former team and date), the
 * new ones convened, those in both told of a schedule change.
 */
function updateNotices(
  previous: EventRef,
  next: EventRef,
  before: readonly string[],
  after: readonly string[] | null,
  scheduleMoved: boolean,
): AttendanceDelivery[] {
  if (after === null)
    return scheduleMoved
      ? [{ notice: 'changed', event: next, inviteeIds: before }]
      : [];
  const { entered, left } = inviteesDiff(before, after);
  const stayed = before.filter((id) => after.includes(id));
  return [
    { notice: 'withdrawn', event: previous, inviteeIds: left },
    { notice: 'invitation', event: next, inviteeIds: entered },
    ...(scheduleMoved
      ? [{ notice: 'changed' as const, event: next, inviteeIds: stayed }]
      : []),
  ];
}

/**
 * A match written with its officials facet pending asks its owners
 * (officiel-admin) to validate it, off the response path. Already started, it
 * stays pending but triggers no push (nothing left to validate in time).
 */
function askForValidation(
  c: Context<AppEnv>,
  event: MatchEventDto,
  callerId: string,
): void {
  if (event.officialsValidatedAt === null && event.startsAt > clubNow())
    runInBackground(c, notifyOfficialsAdminsOfPendingMatch(c.env, callerId));
}

/** Tells the eligible officials, but the caller, of a match just opened. */
async function announceOpening(
  c: Context<AppEnv>,
  event: MatchEventDto,
  callerId: string,
): Promise<void> {
  const team = await new TeamRepository(c.env.DB).findById(event.teamId);
  // Unknown team: skip the push rather than send a nameless notification.
  if (team)
    runInBackground(
      c,
      notifyEligibleOfficialsOfOpenMatch(c.env, event, team.name, callerId),
    );
}

/** Parses `from` / `to` / `teamId` / `type`; `null` when the window is missing, invalid or too wide. */
function parseQuery(
  params: Record<string, string | undefined>,
): EventsQuery | null {
  const from = validLocalDate(params['from']);
  const to = validLocalDate(params['to']);
  if (!from || !to || from > to) return null;
  if (windowDays(from, to) > EVENT_WINDOW_MAX_DAYS) return null;
  const query: { -readonly [K in keyof EventsQuery]: EventsQuery[K] } = {
    from,
    to,
  };
  if (params['teamId'] !== undefined) {
    if (params['teamId'].length === 0) return null;
    query.teamId = params['teamId'];
  }
  if (params['type'] !== undefined) {
    if (!isEventType(params['type'])) return null;
    query.type = params['type'];
  }
  return query;
}

/**
 * Optional string: `null`/missing → `null`, string → trimmed (empty → `null`),
 * longer than `max` characters or not a string → invalid (`undefined`).
 */
function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return undefined;
  const t = value.trim();
  if (t.length === 0) return null;
  return t.length <= max ? t : undefined;
}

/** Non-empty strings without duplicates; `null` when it is not such a list. */
function uniqueIds(value: unknown): string[] | null {
  return Array.isArray(value) &&
    value.every((id) => typeof id === 'string' && id !== '')
    ? [...new Set(value as string[])]
    : null;
}

/** Invited roles without duplicates; `null` when one cannot be invited. */
function invitedRoles(value: unknown): InvitableRole[] | null {
  const roles = uniqueIds(value);
  return roles?.every((r) => (INVITABLE_ROLES as readonly string[]).includes(r))
    ? (roles as InvitableRole[])
    : null;
}

/** The message of a refused body: the two rules of « Autre » are named. */
function inputRefusal(body: unknown): string {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<
    string,
    unknown
  >;
  if (hasInvalidOfficialsLeadDays(body)) return OFFICIALS_LEAD_DAYS_MESSAGE;
  if (b['type'] !== 'autre') return 'Champs invalides.';
  if (
    uniqueIds(b['teamIds'])?.length === 0 &&
    uniqueIds(b['roles'])?.length === 0
  )
    return 'Choisissez au moins une équipe ou un rôle.';
  const title = b['title'];
  return typeof title === 'string' && title.trim() !== ''
    ? 'Champs invalides.'
    : 'Le titre est obligatoire.';
}

/**
 * Validates a full `EventInput` (format + time rules); `null` when invalid.
 * A match or a training names one team; « Autre » names teams and roles (at
 * least one) and needs a title. `officials` is only accepted on a match and
 * when `allowOfficials` (creation); on update the requirement goes through
 * `/officiels/besoin`.
 */
function parseInput(
  body: unknown,
  options: { allowOfficials: boolean },
): EventInput | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  // The opening lead goes with the requirement of a match being created.
  const leadDays = b['officialsLeadDays'];
  if (
    leadDays !== undefined &&
    (!options.allowOfficials ||
      b['type'] !== 'match' ||
      b['officials'] === undefined ||
      validOfficialsLeadDays(leadDays) === null)
  )
    return null;
  const type = isEventType(b['type']) ? b['type'] : null;
  const startsAt = validLocalDateTime(b['startsAt']);
  const endsAt = validLocalDateTime(b['endsAt']);
  const meetingAt =
    b['meetingAt'] === null || b['meetingAt'] === undefined
      ? null
      : validLocalDateTime(b['meetingAt']);
  if (!type || !startsAt || !endsAt) return null;
  if (
    b['meetingAt'] !== null &&
    b['meetingAt'] !== undefined &&
    meetingAt === null
  )
    return null;
  const title = optionalText(b['title'], EVENT_TEXT_MAX.title);
  const location = optionalText(b['location'], EVENT_TEXT_MAX.location);
  const notes = optionalText(b['notes'], EVENT_TEXT_MAX.notes);
  if (title === undefined || location === undefined || notes === undefined)
    return null;
  if (checkEventTimes(startsAt, endsAt, meetingAt) !== null) return null;
  const isPrivate = b['isPrivate'];
  if (isPrivate !== undefined && typeof isPrivate !== 'boolean') return null;
  const invitation = parseInvitationInput(body);
  if (!invitation) return null;
  const common = {
    startsAt,
    endsAt,
    meetingAt,
    location,
    notes,
    isPrivate,
    inviteLeadDays: invitation.leadDays,
    inviteesMode: invitation.mode,
    inviteeIds: invitation.inviteeIds,
    responses: invitation.responses,
  };
  if (type === 'autre') {
    const teamIds = uniqueIds(b['teamIds']);
    const roles = invitedRoles(b['roles']);
    if (!teamIds || !roles || teamIds.length + roles.length === 0) return null;
    if (title === null || b['officials'] !== undefined) return null;
    return { ...common, type, title, teamIds, roles };
  }
  const teamId =
    typeof b['teamId'] === 'string' && b['teamId'].length > 0
      ? b['teamId']
      : null;
  if (!teamId) return null;
  const base = { ...common, teamId, title };
  if (type === 'match') {
    if (b['officials'] === undefined) return { ...base, type: 'match' };
    if (!options.allowOfficials) return null;
    const officials = parseRequirement(b['officials']);
    if (!officials) return null;
    return {
      ...base,
      type: 'match',
      officials,
      officialsLeadDays: leadDays as number | undefined,
    };
  }
  if (b['officials'] !== undefined) return null;
  return { ...base, type: 'entrainement' };
}

const SERIES_LEAD_DAYS_MESSAGE =
  'Une série se convoque de 1 à 365 jours avant.';

/** A series (or its grouped edit) cannot be invited « at once » (`0`). */
function hasInvalidSeriesLeadDays(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const days = (body as Record<string, unknown>)['inviteLeadDays'];
  return days !== undefined && validSeriesLeadDays(days) === null;
}

/** The 400 message of a refused series body. */
function seriesRefusal(body: unknown): string {
  return hasInvalidSeriesLeadDays(body)
    ? SERIES_LEAD_DAYS_MESSAGE
    : 'Champs invalides.';
}

/**
 * Validates a `POST /events/series` body and computes its sessions; `null` when
 * it is not a training, when its days or end date are invalid, or when it would
 * create nothing.
 */
function parseSeriesInput(body: unknown): {
  input: TrainingEventInput;
  occurrences: SeriesOccurrence[];
} | null {
  const input = parseInput(body, { allowOfficials: false });
  if (!input || input.type !== 'entrainement') return null;
  if (hasInvalidSeriesLeadDays(body)) return null;
  const { weekdays, until } = body as Record<string, unknown>;
  if (
    !Array.isArray(weekdays) ||
    !weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  )
    return null;
  const end = validLocalDate(until);
  if (!end || end > seriesUntilMax(input.startsAt.slice(0, 10))) return null;
  const occurrences = seriesOccurrences(input, end, weekdays as number[]);
  return occurrences.length > 0 ? { input, occurrences } : null;
}

/**
 * The session targeted by a `/suivantes` route, or the refusal to send: missing
 * OR out of scope → same 404 (existence oracle, see PUT), outside a series → 409.
 */
async function loadSeriesSession(c: Context<AppEnv>): Promise<
  | Response
  | {
      events: EventRepository;
      session: TeamEventDto;
      seriesId: string;
      access: CallerAccess;
    }
> {
  const events = new EventRepository(c.env.DB);
  const session = await events.findById(c.req.param('id') ?? '');
  const { access } = await resolveRequest(c);
  // An « Autre » event is never part of a series.
  if (
    !session ||
    session.type === 'autre' ||
    !inScope(access.teamScope, session.teamId)
  )
    return error(
      c,
      404,
      EVENT_ERROR_CODES.EVENT_NOT_FOUND,
      'Évènement introuvable.',
    );
  if (session.seriesId === null)
    return error(
      c,
      409,
      EVENT_ERROR_CODES.NOT_IN_SERIES,
      'Cet évènement ne fait pas partie d’une série.',
    );
  return { events, session, seriesId: session.seriesId, access };
}

/**
 * Validates a `PUT /events/:id/suivantes` body against its session: team, type
 * and date cannot change on a group of sessions, and `isPrivate` is required
 * (no earlier client calls this route).
 */
function parseFollowingInput(
  body: unknown,
  session: TeamEventDto,
): (TrainingEventInput & { readonly isPrivate: boolean }) | null {
  const input = parseInput(body, { allowOfficials: false });
  if (
    !input ||
    input.type !== 'entrainement' ||
    input.isPrivate === undefined ||
    hasInvalidSeriesLeadDays(body) ||
    input.teamId !== session.teamId ||
    input.startsAt.slice(0, 10) !== session.startsAt.slice(0, 10)
  )
    return null;
  return { ...input, isPrivate: input.isPrivate };
}

// Open to every signed-in account, roles or not (a parent without a role reads
// the events of their player child): what each one sees and edits is narrowed
// by `resolveAccess`.
const signedIn = requireAuth;

export const eventsRoute = new Hono<AppEnv>()
  .get('/events/teams', signedIn, async (c) => {
    const { access } = await resolveRequest(c);
    const related = relatedTeamIds(access);
    const teams: EventTeamDto[] = (await new TeamRepository(c.env.DB).list())
      .filter(
        (t) =>
          seesAllTeams(access) ||
          inScope(access.teamScope, t.id) ||
          related.has(t.id),
      )
      .map((t) => ({
        ...t,
        editable: inScope(access.teamScope, t.id),
        coached: access.coachedTeamIds.has(t.id),
      }));
    if (teams.length === 0 && (await invitedByRole(c.env.DB, access)))
      return c.json({ teams, invitedByRole: true }, 200);
    return c.json({ teams }, 200);
  })
  .get('/events', signedIn, async (c) => {
    const query = parseQuery(c.req.query());
    if (!query)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Fenêtre from/to (YYYY-MM-DD) requise, filtres invalides.',
      );
    const { access, effective } = await resolveRequest(c);
    if (
      query.teamId &&
      !seesAllTeams(access) &&
      !inScope(access.teamScope, query.teamId) &&
      !relatedTeamIds(access).has(query.teamId)
    ) {
      return error(
        c,
        403,
        EVENT_ERROR_CODES.TEAM_FORBIDDEN,
        'Équipe hors de votre périmètre.',
      );
    }
    const now = clubNow();
    const until = `${query.to}T23:59`;
    const attendance = new AttendanceRepository(c.env.DB);
    const [events, allResponses, officials, rows, withStatuses] =
      await Promise.all([
        new EventRepository(c.env.DB).list(query),
        new OfficialResponseRepository(c.env.DB).listAll(),
        loadOfficials(c.env.DB, effective),
        attendance.rowsOf(subjectIds(access), {
          from: `${query.from}T00:00`,
          to: until,
        }),
        hasEditableScope(access)
          ? attendance.eventsWithStatuses(`${query.from}T00:00`, until)
          : Promise.resolve(new Set<string>()),
      ]);
    const guestRows = await withOtherGuestRows(
      c.env.DB,
      events,
      subjectIds(access),
      rows,
    );
    const ids = new Set(events.map((e) => e.id));
    const responses = allResponses.filter((r) => ids.has(r.event_id));
    const items: EventListItemDto[] = [];
    for (const event of events) {
      const own = responses.filter((r) => r.event_id === event.id);
      const mine = own.find((r) => r.user_id === access.userId);
      if (!canSee(access, event, mine)) continue;
      const editable = isEditable(access, event);
      items.push({
        event: eventForReader(access, event),
        editable,
        officials:
          event.type === 'match' && seesOfficials(access, event, mine)
            ? buildSummary(access, event, own, officials, now)
            : null,
        attendance: buildAttendanceSummary(
          access,
          event,
          guestRows.get(event.id) ?? NO_ROWS,
          withStatuses.has(event.id),
          editable,
          now,
        ),
      });
    }
    return c.json({ events: items }, 200);
  })
  .get('/events/:id/officiels', signedIn, async (c) => {
    const id = c.req.param('id');
    const event = await new EventRepository(c.env.DB).findById(id);
    const { access, effective } = await resolveRequest(c);
    const own = event
      ? await new OfficialResponseRepository(c.env.DB).listForEvent(id)
      : [];
    // Missing OR invisible → same 404 (no existence oracle).
    if (
      !event ||
      !reachesOfficials(
        access,
        event,
        own.find((r) => r.user_id === access.userId),
      )
    ) {
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    }
    if (event.type !== 'match')
      return error(c, 400, EVENT_ERROR_CODES.NOT_A_MATCH, NOT_A_MATCH_MESSAGE);
    return c.json(
      {
        officials: buildDetail(
          access,
          event,
          own,
          await loadOfficials(c.env.DB, effective),
          clubNow(),
        ),
      },
      200,
    );
  })
  .put('/events/:id/officiels/besoin', signedIn, async (c) => {
    const id = c.req.param('id');
    const { access, effective } = await resolveRequest(c);
    if (!access.officialsAdmin)
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Rôle officiel-admin requis.',
      );
    const events = new EventRepository(c.env.DB);
    const event = await events.findById(id);
    // Missing OR invisible (training outside the editable scope) → same 404.
    if (!event || !reachesOfficials(access, event, undefined))
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    if (event.type !== 'match')
      return error(c, 400, EVENT_ERROR_CODES.NOT_A_MATCH, NOT_A_MATCH_MESSAGE);
    const body = await readJson(c);
    const input = parseOfficialsRequirementInput(body);
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        hasInvalidOfficialsLeadDays(body)
          ? OFFICIALS_LEAD_DAYS_MESSAGE
          : 'Besoin invalide.',
      );
    // Lock and "first validation" are decided atomically by the write itself
    // (a concurrent lock or validation since the read above is honoured).
    const outcome = await events.validateOfficials(
      id,
      input.officials,
      access.userId,
      input.officialsLeadDays,
    );
    if (outcome === 'locked')
      return error(
        c,
        409,
        EVENT_ERROR_CODES.MATCH_LOCKED,
        'Match verrouillé : déverrouillez la liste des officiels avant de changer le besoin.',
      );
    // Atomic: a single writer (this request or the Cron) opens and notifies.
    const opened =
      outcome !== 'missing' && (await openIfDue(c.env.DB, id, clubNow()));
    const updated = outcome === 'missing' ? null : await events.findById(id);
    if (!updated || updated.type !== 'match')
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    if (opened) await announceOpening(c, updated, access.userId);
    const responses = new OfficialResponseRepository(c.env.DB);
    return c.json(
      {
        event: updated,
        officials: buildDetail(
          access,
          updated,
          await responses.listForEvent(id),
          await loadOfficials(c.env.DB, effective),
          clubNow(),
        ),
      },
      200,
    );
  })
  .get('/events/:id', signedIn, async (c) => {
    const id = c.req.param('id');
    const event = await new EventRepository(c.env.DB).findById(id);
    const { access, effective } = await resolveRequest(c);
    const own = event
      ? await new OfficialResponseRepository(c.env.DB).listForEvent(id)
      : [];
    // Missing OR invisible (a pending match for an official included) → same
    // 404 (no existence oracle).
    if (
      !event ||
      !canSee(
        access,
        event,
        own.find((r) => r.user_id === access.userId),
      )
    )
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    const mine = own.find((r) => r.user_id === access.userId);
    const now = clubNow();
    const editable = isEditable(access, event);
    const attendance = new AttendanceRepository(c.env.DB);
    const [rows, withStatuses] = await Promise.all([
      attendance.rowsOf(subjectIds(access), { eventId: id }),
      editable && event.invitation.launchedAt !== null
        ? attendance.eventsWithStatuses(event.startsAt, event.startsAt)
        : Promise.resolve(new Set<string>()),
    ]);
    const item: EventListItemDto = {
      event: eventForReader(access, event),
      editable,
      officials:
        event.type === 'match' && seesOfficials(access, event, mine)
          ? buildSummary(
              access,
              event,
              own,
              await loadOfficials(c.env.DB, effective),
              now,
            )
          : null,
      attendance: buildAttendanceSummary(
        access,
        event,
        (
          await withOtherGuestRows(c.env.DB, [event], subjectIds(access), rows)
        ).get(id) ?? NO_ROWS,
        withStatuses.has(id),
        editable,
        now,
      ),
    };
    return c.json(item, 200);
  })
  .post('/events', signedIn, async (c) => {
    const body = await readJson(c);
    const input = parseInput(body, { allowOfficials: true });
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        inputRefusal(body),
      );
    const { access } = await resolveRequest(c);
    if (input.type === 'autre') return createOtherEvent(c, access, input);
    if (!inScope(access.teamScope, input.teamId))
      return error(
        c,
        403,
        EVENT_ERROR_CODES.TEAM_FORBIDDEN,
        'Équipe hors de votre périmètre.',
      );
    const team = await new TeamRepository(c.env.DB).findById(input.teamId);
    if (!team)
      return error(c, 404, EVENT_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    // Officials facet (DF-010): an officiel-admin may set the requirement and
    // the match is born validated; anyone else gets the team default as a
    // proposal, pending validation.
    let seed: MatchOfficialsSeed | null = null;
    if (input.type === 'match') {
      if (input.officials) {
        if (!access.officialsAdmin)
          return error(
            c,
            403,
            AUTH_ERROR_CODES.FORBIDDEN,
            'Rôle officiel-admin requis pour renseigner le besoin en officiels.',
          );
        seed = {
          requirement: input.officials,
          validatedBy: access.userId,
          leadDays: input.officialsLeadDays,
        };
      } else seed = { requirement: teamProposal(team), validatedBy: null };
    }
    const invitees = inviteesRequest(input);
    const refused = await refuseInvitees(c, access, input.teamId, invitees);
    if (refused) return refused;
    const events = new EventRepository(c.env.DB);
    let event = await events.create(input, seed, {
      leadDays: input.inviteLeadDays ?? INVITE_LEAD_DAYS.default,
      mode: invitees?.mode ?? 'team',
      inviteeIds: invitees?.inviteeIds ?? [],
    });
    // Created less than its lead days ahead: convened at once by the pass.
    runInBackground(
      c,
      settleAttendance(c.env, access.userId, { eventIds: [event.id] }),
    );
    if (event.type === 'match') {
      askForValidation(c, event, access.userId);
      if (await openIfDue(c.env.DB, event.id, clubNow())) {
        event = (await events.findById(event.id)) ?? event;
        if (event.type === 'match')
          await announceOpening(c, event, access.userId);
      }
    }
    return c.json({ event: eventForReader(access, event) }, 201);
  })
  .post('/events/series', signedIn, async (c) => {
    const raw = await readJson(c);
    const parsed = parseSeriesInput(raw);
    if (!parsed)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        seriesRefusal(raw),
      );
    const { access } = await resolveRequest(c);
    if (!inScope(access.teamScope, parsed.input.teamId))
      return error(
        c,
        403,
        EVENT_ERROR_CODES.TEAM_FORBIDDEN,
        'Équipe hors de votre périmètre.',
      );
    const team = await new TeamRepository(c.env.DB).findById(
      parsed.input.teamId,
    );
    if (!team)
      return error(c, 404, EVENT_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    const invitees = inviteesRequest(parsed.input);
    const refused = await refuseInvitees(
      c,
      access,
      parsed.input.teamId,
      invitees,
    );
    if (refused) return refused;
    const series = await new EventRepository(c.env.DB).createSeries(
      parsed.input,
      parsed.occurrences,
      {
        leadDays: parsed.input.inviteLeadDays ?? INVITE_LEAD_DAYS.default,
        mode: invitees?.mode ?? 'team',
        inviteeIds: invitees?.inviteeIds ?? [],
      },
    );
    // The sessions already due are convened at once, grouped per recipient.
    runInBackground(
      c,
      settleAttendance(c.env, access.userId, {
        seriesId: series.seriesId,
        fromDate: series.firstStartsAt.slice(0, 10),
      }),
    );
    return c.json({ series }, 201);
  })
  .get('/events/:id/suivantes', signedIn, async (c) => {
    const target = await loadSeriesSession(c);
    if (target instanceof Response) return target;
    return c.json(
      await target.events.followingSessions(
        target.seriesId,
        target.session.startsAt,
        clubNow(),
      ),
      200,
    );
  })
  .put('/events/:id/suivantes', signedIn, async (c) => {
    const target = await loadSeriesSession(c);
    if (target instanceof Response) return target;
    const raw = await readJson(c);
    const input = parseFollowingInput(raw, target.session);
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        seriesRefusal(raw),
      );
    const { events, seriesId, session, access } = target;
    const invitees = inviteesRequest(input);
    const refused = await refuseInvitees(c, access, session.teamId, invitees);
    if (refused) return refused;
    const nowLocal = clubNow();
    const attendance = new AttendanceRepository(c.env.DB);
    // Read before the write: the sessions whose invitees must hear of it.
    const changing = await events.changingSessions(
      seriesId,
      session.startsAt,
      input,
      nowLocal,
    );
    const lists = await inviteeIdsOf(
      c.env.DB,
      changing.map((s) => s.id),
    );
    // One batch: a failure writes nothing, so a retry still sees what
    // changes (and notifies it).
    const statements = [
      events.updateFollowingStatement(
        seriesId,
        session.startsAt,
        input,
        input.inviteLeadDays,
      ),
      // Mode and selection only reach the sessions neither launched, started
      // nor frozen.
      ...(invitees
        ? attendance.seriesInviteesStatements(
            seriesId,
            session.startsAt,
            invitees.mode,
            invitees.inviteeIds,
            nowLocal,
          )
        : []),
      // One choice for every launched session whose schedule changes.
      input.responses === 'reset'
        ? attendance.resetStatusesStatement(changing.map((s) => s.id))
        : null,
      // Every changing session is told « modifié »: a reminder it makes due
      // is settled by that notice.
      remindersStatement(
        c.env.DB,
        changing
          .filter((s) => !s.reminderSent)
          .map((s) => {
            const next = reminderAt(s.launchedAt, s.startsAt);
            return {
              id: s.id,
              reminderAt: next,
              sentAt: settledReminder(next, nowLocal),
            };
          }),
      ),
    ].filter((s): s is D1PreparedStatement => s !== null);
    // The first statement, always present, writes the sessions.
    const [sessionsUpdate] = await c.env.DB.batch(statements);
    const count = sessionsUpdate.meta.changes;
    const deliveries: AttendanceDelivery[] = (
      await eventRefs(c.env.DB, changing)
    ).map((event) => ({
      notice: 'changed',
      event,
      inviteeIds: lists.get(event.id) ?? [],
    }));
    runInBackground(
      c,
      settleAttendance(
        c.env,
        access.userId,
        // Every session keeps its date: those of that day on were written.
        { seriesId, fromDate: session.startsAt.slice(0, 10) },
        deliveries,
      ),
    );
    const event = await events.findById(session.id);
    if (!event)
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    return c.json({ event: eventForReader(access, event), count }, 200);
  })
  .delete('/events/:id/suivantes', signedIn, async (c) => {
    const target = await loadSeriesSession(c);
    if (target instanceof Response) return target;
    const { events, seriesId, session, access } = target;
    // Read before the delete: the invitees of the notifiable sessions.
    const launched = await events.launchedFollowing(
      seriesId,
      session.startsAt,
      clubNow(),
    );
    const [lists, refs] = await Promise.all([
      inviteeIdsOf(
        c.env.DB,
        launched.map((s) => s.id),
      ),
      eventRefs(c.env.DB, launched),
    ]);
    const count = await events.deleteFollowing(seriesId, session.startsAt);
    if (refs.length > 0)
      runInBackground(
        c,
        sendAttendanceNotifications(
          c.env,
          refs.map((event) => ({
            notice: 'cancelled',
            event,
            inviteeIds: lists.get(event.id) ?? [],
          })),
          { actorId: access.userId, drain: true },
        ),
      );
    return c.json({ count }, 200);
  })
  .put('/events/:id', signedIn, async (c) => {
    const id = c.req.param('id');
    const events = new EventRepository(c.env.DB);
    let existing = await events.findById(id);
    const { access } = await resolveRequest(c);
    // Missing OR not editable → same 404, before any body parsing: never reveal
    // that another team's event exists (oracle).
    if (!existing || !isEditable(access, existing)) {
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    }
    const body = await readJson(c);
    const input = parseInput(body, { allowOfficials: false });
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        inputRefusal(body),
      );
    // Locked match: the type is frozen (retained officials depend on it);
    // times, place and notes stay editable. Unlock first.
    if (existing.type === 'match' && existing.locked && input.type !== 'match')
      return error(
        c,
        409,
        EVENT_ERROR_CODES.MATCH_LOCKED,
        'Match verrouillé : déverrouillez la liste des officiels avant de changer le type.',
      );
    // Moving to an out-of-scope team: explicit refusal (no existence leak, the
    // target event already being in the caller's scope).
    let team: TeamDto | null = null;
    if (input.type === 'autre') {
      const refusedTargets = await refuseOtherTargets(c, access, input);
      if (refusedTargets) return refusedTargets;
    } else {
      if (!inScope(access.teamScope, input.teamId))
        return error(
          c,
          403,
          EVENT_ERROR_CODES.TEAM_FORBIDDEN,
          'Équipe hors de votre périmètre.',
        );
      team = await new TeamRepository(c.env.DB).findById(input.teamId);
      if (!team)
        return error(
          c,
          404,
          EVENT_ERROR_CODES.NOT_FOUND,
          'Équipe introuvable.',
        );
    }
    // A training turned into a match gets the team proposal (pending); a
    // pending match moved to another team gets the new team's proposal. A
    // validated match keeps its requirement whatever the team.
    const becomesMatch = input.type === 'match' && existing.type !== 'match';
    const pendingTeamChange =
      input.type === 'match' &&
      existing.type === 'match' &&
      existing.officialsValidatedAt === null &&
      existing.teamId !== input.teamId;
    const proposal =
      team && (becomesMatch || pendingTeamChange) ? teamProposal(team) : null;

    const nowLocal = clubNow();
    const other = existing.type === 'autre' || input.type === 'autre';
    const teamChanged =
      existing.type !== 'autre' &&
      input.type !== 'autre' &&
      existing.teamId !== input.teamId;
    // The invitee fields only apply to an event that, once written, is
    // neither launched nor started; otherwise they are ignored: after the
    // launch the coach edits the invitees through `…/presences/invites`.
    const invitees =
      existing.invitation.launchedAt === null && input.startsAt > nowLocal
        ? inviteesRequest(input)
        : null;
    if (input.type !== 'autre') {
      const refused = await refuseInvitees(c, access, input.teamId, invitees);
      if (refused) return refused;
    } else if (
      invitees &&
      !(await arePlayersOf(c.env.DB, input.teamIds, invitees.inviteeIds))
    )
      return invalidInvitees(c);
    // Its history is written from the teams and roles it had.
    if (
      other &&
      existing.invitation.frozenAt === null &&
      existing.startsAt <= nowLocal
    ) {
      await freezeEvents(c.env.DB, [id], nowLocal);
      existing = (await events.findById(id)) ?? existing;
    }
    // Launched and upcoming once written (the launch itself is never undone
    // by an update): a started event moved ahead is notified too.
    const notifiable = isNotifiable(
      { ...existing, startsAt: input.startsAt },
      nowLocal,
    );
    const before = notifiable
      ? await currentInviteeIds(c.env.DB, existing)
      : [];
    const scheduleMoved = scheduleChanged(existing, input);

    const event = await events.update(id, input, proposal, {
      leadDays: input.inviteLeadDays,
      resetResponses:
        input.responses === 'reset' &&
        notifiable &&
        scheduleMoved &&
        !teamChanged,
      notifiedAt: notifiable && scheduleMoved ? nowLocal : null,
      nowLocal,
    });
    if (!event)
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    let deliveries: AttendanceDelivery[] = [];
    if (notifiable) {
      // From the event as loaded: a read would give the new teams.
      const previous =
        existing.type === 'autre'
          ? otherRef(existing)
          : teamChanged || other
            ? (await eventRefs(c.env.DB, [dueEventOf(existing)]))[0]
            : null;
      const [next] = await eventRefs(c.env.DB, [dueEventOf(event)]);
      const after =
        teamChanged || other
          ? ((await inviteeIdsOf(c.env.DB, [id])).get(id) ?? [])
          : null;
      deliveries = updateNotices(
        previous ?? next,
        next,
        before,
        after,
        scheduleMoved,
      );
    }
    // Not launched: `setInvitees` notifies nobody. The ids were checked
    // above; a player leaving the team in between only drops the selection
    // (the response shows the mode as written).
    if (invitees) {
      if (event.type === 'autre')
        await setOtherInvitees(
          c.env,
          event,
          'all',
          invitees,
          access.userId,
          nowLocal,
        );
      else if (team)
        await setInvitees(
          c.env,
          event,
          team.name,
          invitees,
          access.userId,
          nowLocal,
        );
    }
    // Also freezes at once a started event that changed team.
    runInBackground(
      c,
      settleAttendance(c.env, access.userId, { eventIds: [id] }, deliveries),
    );
    // A training turned into a match is born pending: nothing to open.
    if (becomesMatch && event.type === 'match')
      askForValidation(c, event, access.userId);
    const written = invitees ? await events.findById(id) : event;
    return c.json({ event: eventForReader(access, written ?? event) }, 200);
  })
  .delete('/events/:id', signedIn, async (c) => {
    const id = c.req.param('id');
    const events = new EventRepository(c.env.DB);
    const existing = await events.findById(id);
    const { access } = await resolveRequest(c);
    // Missing OR not editable → same 404 (existence oracle, see PUT).
    if (!existing || !isEditable(access, existing)) {
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    }
    if (existing.type === 'match' && existing.locked) {
      return error(
        c,
        409,
        EVENT_ERROR_CODES.MATCH_LOCKED,
        'Match verrouillé : déverrouillez la liste des officiels avant de supprimer.',
      );
    }
    // Read before the delete: who was expected, with the team name.
    const nowLocal = clubNow();
    let deliveries: AttendanceDelivery[] = [];
    if (isNotifiable(existing, nowLocal)) {
      const [lists, [event]] = await Promise.all([
        inviteeIdsOf(c.env.DB, [id]),
        eventRefs(c.env.DB, [dueEventOf(existing)]),
      ]);
      deliveries = [
        { notice: 'cancelled', event, inviteeIds: lists.get(id) ?? [] },
      ];
    }
    await events.delete(id);
    if (deliveries.length > 0)
      runInBackground(
        c,
        sendAttendanceNotifications(c.env, deliveries, {
          actorId: access.userId,
          drain: true,
        }),
      );
    return c.body(null, 204);
  })
  .put('/events/:id/officiels/reponse', signedIn, async (c) => {
    const id = c.req.param('id');
    const { access, effective } = await resolveRequest(c);
    const now = clubNow();
    const outcome = await applyOfficialAnswer(
      c.env.DB,
      access,
      id,
      parseResponse(await readJson(c)),
      now,
    );
    if (!outcome.ok) return officialAnswerRefused(c, outcome.refusal);
    return c.json(
      {
        officials: buildSummary(
          access,
          outcome.event,
          await new OfficialResponseRepository(c.env.DB).listForEvent(id),
          await loadOfficials(c.env.DB, effective),
          now,
        ),
      },
      200,
    );
  })
  .put('/events/:id/officiels/verrou', signedIn, async (c) => {
    const id = c.req.param('id');
    const { access, effective } = await resolveRequest(c);
    if (!access.officialsAdmin)
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Rôle officiel-admin requis.',
      );
    const events = new EventRepository(c.env.DB);
    const responses = new OfficialResponseRepository(c.env.DB);
    const event = await events.findById(id);
    // Missing OR invisible (training outside the editable scope) → same 404,
    // like the read routes (no existence oracle).
    if (!event || !reachesOfficials(access, event, undefined))
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    if (event.type !== 'match')
      return error(c, 400, EVENT_ERROR_CODES.NOT_A_MATCH, NOT_A_MATCH_MESSAGE);
    if (event.officialsValidatedAt === null)
      return error(
        c,
        409,
        EVENT_ERROR_CODES.OFFICIALS_NOT_VALIDATED,
        'Validez le besoin en officiels avant de verrouiller.',
      );
    if (!requiresOfficials(event.officials))
      return error(
        c,
        409,
        EVENT_ERROR_CODES.NO_OFFICIALS_REQUIRED,
        'Aucun officiel requis : rien à verrouiller.',
      );
    const input = parseLockRequest(await readJson(c));
    if (!input)
      return error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Sélection invalide.',
      );
    if (event.locked)
      return error(
        c,
        409,
        EVENT_ERROR_CODES.MATCH_LOCKED,
        'Déjà verrouillé : déverrouillez avant de modifier la sélection.',
      );
    const own = await responses.listForEvent(id);
    const officials = await loadOfficials(c.env.DB, effective);
    const notRetainable = () =>
      error(
        c,
        400,
        EVENT_ERROR_CODES.VALIDATION_ERROR,
        'Un officiel retenu est absent, présent sur un autre poste ou inéligible.',
      );
    // Attendees still eligible on the post they chose, or eligible officials
    // who have not answered.
    for (const post of OFFICIAL_POSTS) {
      for (const userId of input.retained[post]) {
        const row = own.find((r) => r.user_id === userId);
        if (!isRetainable(userId, post, row, event, officials)) {
          return notRetainable();
        }
      }
    }
    try {
      await responses.lock(id, input.retained);
    } catch (cause) {
      // A response given since the check above.
      if (isStaleSelection(cause)) return notRetainable();
      throw cause;
    }
    const locked = (await events.findById(id)) as typeof event;
    return c.json(
      {
        officials: buildDetail(
          access,
          locked,
          await responses.listForEvent(id),
          officials,
          clubNow(),
        ),
      },
      200,
    );
  })
  .delete('/events/:id/officiels/verrou', signedIn, async (c) => {
    const id = c.req.param('id');
    const { access, effective } = await resolveRequest(c);
    if (!access.officialsAdmin)
      return error(
        c,
        403,
        AUTH_ERROR_CODES.FORBIDDEN,
        'Rôle officiel-admin requis.',
      );
    const events = new EventRepository(c.env.DB);
    const responses = new OfficialResponseRepository(c.env.DB);
    const event = await events.findById(id);
    // Missing OR invisible (training outside the editable scope) → same 404,
    // like the read routes (no existence oracle).
    if (!event || !reachesOfficials(access, event, undefined))
      return error(
        c,
        404,
        EVENT_ERROR_CODES.EVENT_NOT_FOUND,
        'Évènement introuvable.',
      );
    if (event.type !== 'match')
      return error(c, 400, EVENT_ERROR_CODES.NOT_A_MATCH, NOT_A_MATCH_MESSAGE);
    await responses.unlock(id);
    const unlocked = (await events.findById(id)) as typeof event;
    return c.json(
      {
        officials: buildDetail(
          access,
          unlocked,
          await responses.listForEvent(id),
          await loadOfficials(c.env.DB, effective),
          clubNow(),
        ),
      },
      200,
    );
  });
