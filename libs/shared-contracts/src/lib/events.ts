/**
 * API contract for club **events** (matches / trainings / other) — spec 2026-09-21,
 * DF-003 (Matches entity = event of type `match`); officials requirement on
 * matches, spec 2026-09-22; facets validated by role, spec 2026-10-11.
 * Published in `libs/shared-contracts` (boundary DT-013).
 *
 * Single source of truth for:
 * - the list of types (`EVENT_TYPES`) and the discriminated union `EventDto`;
 * - the event date format: **club local time without timezone**,
 *   `YYYY-MM-DDTHH:mm` (Europe/Paris implied), comparable as text;
 * - the time rules shared by front and API (`checkEventTimes`);
 * - the domain error codes (DT-027).
 */

import type {
  EventAttendanceSummaryDto,
  EventInvitationDto,
  InviteesMode,
  ResponsesChoice,
} from './attendance';
import { ROLES, type Role } from './auth';
import {
  parseRequirement,
  validOfficialsLeadDays,
  type MatchOfficialsSummaryDto,
  type OfficialsOpeningDto,
  type OfficialsRequirement,
} from './officials';
import type { TeamDto } from './referentiel';

export const EVENT_TYPES = ['match', 'entrainement', 'autre'] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export function isEventType(value: unknown): value is EventType {
  return (
    typeof value === 'string' &&
    (EVENT_TYPES as readonly string[]).includes(value)
  );
}

/** A role an « Autre » event can invite: every role but the player one. */
export type InvitableRole = Exclude<Role, 'joueur'>;

export const INVITABLE_ROLES: readonly InvitableRole[] = ROLES.filter(
  (role): role is InvitableRole => role !== 'joueur',
);

/**
 * Facets of an event (spec 2026-10-11, DT-042): a group of fields owned by one
 * role, which alone sees it at creation and validates it afterwards. Each
 * facet lives in its own 1:1 satellite carrying `validated_at`/`validated_by`.
 * Today: `officials` (owner `officiel-admin`, matches only).
 */
export const EVENT_FACETS = ['officials'] as const;

export type EventFacet = (typeof EVENT_FACETS)[number];

interface EventBase {
  readonly id: string;
  /** `YYYY-MM-DDTHH:mm`, local time. */
  readonly startsAt: string;
  /** `YYYY-MM-DDTHH:mm`, local time, strictly after `startsAt`. */
  readonly endsAt: string;
  /** `YYYY-MM-DDTHH:mm`, local time, ≤ `startsAt`, or `null`. */
  readonly meetingAt: string | null;
  readonly location: string | null;
  readonly notes: string | null;
  /** `true` = removed from the public showcase (DF-014). */
  readonly isPrivate: boolean;
  /** Series of a training session (DF-016); `null` outside a series, always on a match. */
  readonly seriesId: string | null;
  /** When the invitees are convoked, and the state of that cycle. */
  readonly invitation: EventInvitationDto;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** A match or a training belongs to exactly one team. */
interface TeamEventBase extends EventBase {
  readonly teamId: string;
  readonly title: string | null;
}

/** Match. The officials requirement lives in the `match_officials` satellite (DT-034 revised). */
export interface MatchEventDto extends TeamEventBase {
  readonly type: 'match';
  readonly officials: OfficialsRequirement;
  readonly locked: boolean;
  /** UTC, `null` if not locked. */
  readonly lockedAt: string | null;
  /** UTC timestamp of the officials facet validation by an `officiel-admin`; `null` = pending. */
  readonly officialsValidatedAt: string | null;
  /** Opening settings, served to the `officiel-admin` only (`null` otherwise). */
  readonly officialsOpening: OfficialsOpeningDto | null;
}

/** Training. */
export interface TrainingEventDto extends TeamEventBase {
  readonly type: 'entrainement';
}

/** A team of an « Autre » event, named even for a caller who does not follow it. */
export interface OtherEventTeamDto {
  readonly id: string;
  readonly name: string;
  /** Who of the team is invited. */
  readonly inviteesMode: InviteesMode;
}

/**
 * Neither a match nor a training: shared by any number of teams and invited
 * roles (at least one of the two), with no officials. It has no `teamId`:
 * read its teams through `eventTeamIds`.
 */
export interface OtherEventDto extends EventBase {
  readonly type: 'autre';
  /** Sorted by name; empty when only roles are invited. */
  readonly teams: readonly OtherEventTeamDto[];
  readonly roles: readonly InvitableRole[];
  readonly title: string;
}

/** An event of exactly one team. */
export type TeamEventDto = MatchEventDto | TrainingEventDto;

/** Event, discriminated by `type`. */
export type EventDto = MatchEventDto | TrainingEventDto | OtherEventDto;

/** Teams of an event, whatever its type. */
export function eventTeamIds(
  event:
    | Pick<MatchEventDto, 'type' | 'teamId'>
    | Pick<TrainingEventDto, 'type' | 'teamId'>
    | Pick<OtherEventDto, 'type' | 'teams'>,
): readonly string[] {
  return event.type === 'autre'
    ? event.teams.map((team) => team.id)
    : [event.teamId];
}

const TYPE_LABELS: Record<EventType, string> = {
  match: 'Match',
  entrainement: 'Entraînement',
  autre: 'Autre',
};

export function typeLabel(type: EventType): string {
  return TYPE_LABELS[type];
}

export function eventLabel(
  event: Pick<EventDto, 'type' | 'title'>,
  teamName: string,
): string {
  return event.title ?? `${typeLabel(event.type)} ${teamName}`;
}

/**
 * Facets still waiting for their owner's validation. Derived, never stored.
 * Computes the event's **global** state: an event is "à valider" iff the
 * result is non-empty (per-event badge in the list and month views). A
 * facet's owner UI reads that facet's own indicator instead (officials:
 * `officialsValidatedAt` / `MatchOfficialsSummaryDto.validated`). A training
 * has no facet.
 */
export function pendingFacets(event: EventDto): readonly EventFacet[] {
  return event.type === 'match' && event.officialsValidatedAt === null
    ? ['officials']
    : [];
}

/**
 * Maximum lengths of free text fields, enforced on **server and client**
 * (defensive bound: the `events` table has unbounded `TEXT` columns). Title
 * and location are short labels; notes hold longer text.
 */
export const EVENT_TEXT_MAX = {
  title: 200,
  location: 200,
  notes: 2000,
} as const;

/**
 * Maximum span (inclusive days) of a `GET /events` window, a defensive
 * server-side bound: screen views never exceed a year, so an authenticated
 * caller cannot request an arbitrary range that would load the whole table in
 * memory before scope filtering. ~13 months of margin.
 */
export const EVENT_WINDOW_MAX_DAYS = 400;

/** Inclusive days between two already validated `YYYY-MM-DD` dates (`from` ≤ `to`). */
export function windowDays(from: string, to: string): number {
  const utcMs = (d: string) =>
    Date.UTC(
      Number(d.slice(0, 4)),
      Number(d.slice(5, 7)) - 1,
      Number(d.slice(8, 10)),
    );
  return (utcMs(to) - utcMs(from)) / 86_400_000 + 1;
}

interface EventInputBase {
  readonly startsAt: string;
  readonly endsAt: string;
  readonly meetingAt: string | null;
  readonly location: string | null;
  readonly notes: string | null;
  /**
   * Optional for earlier PWA clients: absent -> `false` on creation, the
   * existing value on update (DT-051).
   */
  readonly isPrivate?: boolean;
  /** Days before the start the invitation goes out; absent -> 7 on creation, unchanged on update. */
  readonly inviteLeadDays?: number;
  /** Who is invited; absent -> unchanged (`team` on creation). */
  readonly inviteesMode?: InviteesMode;
  /** Invited players in `selection` mode. */
  readonly inviteeIds?: readonly string[];
  /** On update: keep or reset the answers; absent -> keep. */
  readonly responses?: ResponsesChoice;
}

interface TeamEventInputBase extends EventInputBase {
  readonly teamId: string;
  readonly title: string | null;
}

/**
 * Match. `officials` is optional: present, it is reserved to an `officiel-admin`
 * caller and the match is born validated; absent, the server copies the team
 * default as a proposal and the facet is pending. Never accepted by
 * `PUT /events/:id` (the requirement goes through `PUT /events/:id/officiels/besoin`).
 */
export interface MatchEventInput extends TeamEventInputBase {
  readonly type: 'match';
  readonly officials?: OfficialsRequirement;
  /** With `officials`, on creation only: `0` = at once; absent -> 15. */
  readonly officialsLeadDays?: number;
}

/** Training: no officials requirement (an `officials` field is refused). */
export interface TrainingEventInput extends TeamEventInputBase {
  readonly type: 'entrainement';
}

/** « Autre »: at least one team or one role, and a title. */
export interface OtherEventInput extends EventInputBase {
  readonly type: 'autre';
  readonly teamIds: readonly string[];
  readonly roles: readonly InvitableRole[];
  readonly title: string;
}

/** Create / update body (full replacement, explicit nullables), discriminated by `type`. */
export type TeamEventInput = MatchEventInput | TrainingEventInput;

export type EventInput = TeamEventInput | OtherEventInput;

/** Body of `PUT /events/:id/officiels/besoin` (validation or later edit of the requirement). */
export interface OfficialsRequirementInput {
  readonly officials: OfficialsRequirement;
  /** `0` = open at once; absent -> unchanged. Ignored once the match is open. */
  readonly officialsLeadDays?: number;
}

export function parseOfficialsRequirementInput(
  value: unknown,
): OfficialsRequirementInput | null {
  if (typeof value !== 'object' || value === null) return null;
  const body = value as Record<string, unknown>;
  const officials = parseRequirement(body['officials']);
  if (!officials) return null;
  if (body['officialsLeadDays'] === undefined) return { officials };
  const officialsLeadDays = validOfficialsLeadDays(body['officialsLeadDays']);
  return officialsLeadDays === null ? null : { officials, officialsLeadDays };
}

/**
 * Team as served by `GET /events/teams`: `editable` = within the caller's
 * editable team scope, `coached` = the caller coaches it (a `bureau-admin`
 * edits every team without coaching any).
 */
export type EventTeamDto = TeamDto & {
  readonly editable: boolean;
  readonly coached: boolean;
};

/** Body of `GET /events/teams`. */
export interface EventTeamsResponse {
  readonly teams: readonly EventTeamDto[];
  /**
   * Set only for a caller without any team whom a role invites to an « Autre »
   * event: they still have events to read.
   */
  readonly invitedByRole?: true;
}

/** Row of `GET /events`: the event, what the caller can do with it, and the officials summary (matches only). */
export interface EventListItemDto {
  readonly event: EventDto;
  readonly editable: boolean;
  readonly officials: MatchOfficialsSummaryDto | null;
  /** `null` when the caller has neither the Présences tab nor the edit right. */
  readonly attendance: EventAttendanceSummaryDto | null;
}

/** Parameters of `GET /events`: mandatory window (`YYYY-MM-DD`, inclusive). */
export interface EventsQuery {
  readonly from: string;
  readonly to: string;
  readonly teamId?: string;
  readonly type?: EventType;
}

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function isCalendarDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/** Validates a real `YYYY-MM-DD` date; returns the value or `null`. */
export function validLocalDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = LOCAL_DATE.exec(value);
  if (!m) return null;
  return isCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))
    ? value
    : null;
}

/** Validates a real local `YYYY-MM-DDTHH:mm` instant; returns the value or `null`. */
export function validLocalDateTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = LOCAL_DATETIME.exec(value);
  if (!m) return null;
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (hour > 23 || minute > 59) return null;
  return isCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))
    ? value
    : null;
}

export type EventTimeError = 'END_NOT_AFTER_START' | 'MEETING_AFTER_START';

/**
 * Time rules (spec § 2): end strictly after start, meeting at or before start.
 * Lexicographic comparison: the format has a fixed width. Assumes values
 * already validated by `validLocalDateTime`.
 */
export function checkEventTimes(
  startsAt: string,
  endsAt: string,
  meetingAt: string | null,
): EventTimeError | null {
  if (endsAt <= startsAt) return 'END_NOT_AFTER_START';
  if (meetingAt !== null && meetingAt > startsAt) return 'MEETING_AFTER_START';
  return null;
}

/** Stable error codes of the events domain. */
export const EVENT_ERROR_CODES = {
  /** Invalid body or parameters (format, time rule, missing window). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  /** Target event not found. */
  EVENT_NOT_FOUND: 'EVENT_NOT_FOUND',
  /** Referenced team not found. */
  NOT_FOUND: 'NOT_FOUND',
  /** Team outside the caller's scope (unattached coach). */
  TEAM_FORBIDDEN: 'TEAM_FORBIDDEN',
  /** Locked match: response, re-lock, requirement/type change, deletion refused. */
  MATCH_LOCKED: 'MATCH_LOCKED',
  /** Match started: response refused. */
  MATCH_STARTED: 'MATCH_STARTED',
  /** Present requested on a post the caller is not eligible for. */
  NOT_ELIGIBLE: 'NOT_ELIGIBLE',
  /** `/officiels*` route called on a training. */
  NOT_A_MATCH: 'NOT_A_MATCH',
  /** Officials facet still pending: lock and official responses refused. */
  OFFICIALS_NOT_VALIDATED: 'OFFICIALS_NOT_VALIDATED',
  /** Match validated but not yet open to the officials: responses refused. */
  OFFICIALS_NOT_OPEN: 'OFFICIALS_NOT_OPEN',
  /** Lock refused: the validated requirement asks for no official. */
  NO_OFFICIALS_REQUIRED: 'NO_OFFICIALS_REQUIRED',
  /** `/suivantes` route called on an event outside any series. */
  NOT_IN_SERIES: 'NOT_IN_SERIES',
  /** Attendance answer before the invitation is launched. */
  ATTENDANCE_NOT_LAUNCHED: 'ATTENDANCE_NOT_LAUNCHED',
  /** Attendance answer on an event already started. */
  EVENT_STARTED: 'EVENT_STARTED',
  /** Attendance answer for a user who is not invited. */
  NOT_INVITED: 'NOT_INVITED',
} as const;

export type EventErrorCode =
  (typeof EVENT_ERROR_CODES)[keyof typeof EVENT_ERROR_CODES];

/** Tabs of the event dialog. */
export const EVENT_TABS = ['detail', 'presences', 'officiels'] as const;
export type EventTab = (typeof EVENT_TABS)[number];

/**
 * Query parameters read by `/evenements` and written by the API into push
 * notification links (DF-010). `event`: opens the consultation dialog of one
 * event; `staffing`: preselects the staffing filter
 * (officiel-admin only); `answer`: preselects the "to answer" filter.
 */
export const EVENTS_QUERY_PARAMS = {
  event: 'evenement',
  staffing: 'effectif',
  answer: 'reponse',
} as const;

/** Staffing filter value meaning "officials facet pending". */
export const EVENTS_STAFFING_PENDING = 'a-valider';

/** Answer filter value meaning "an answer is missing". */
export const EVENTS_ANSWER_PENDING = 'a-repondre';

export type EventsUrlTarget =
  | { readonly eventId: string }
  | { readonly staffing: typeof EVENTS_STAFFING_PENDING }
  | { readonly toAnswer: true };

/**
 * `/evenements?evenement=<id>`, `/evenements?effectif=a-valider`
 * or `/evenements?reponse=a-repondre`.
 */
export function eventsUrl(target: EventsUrlTarget): string {
  if ('toAnswer' in target) {
    return `/evenements?${EVENTS_QUERY_PARAMS.answer}=${EVENTS_ANSWER_PENDING}`;
  }
  if ('staffing' in target) {
    return `/evenements?${EVENTS_QUERY_PARAMS.staffing}=${target.staffing}`;
  }
  return `/evenements?${EVENTS_QUERY_PARAMS.event}=${encodeURIComponent(target.eventId)}`;
}
