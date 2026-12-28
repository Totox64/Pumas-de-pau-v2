import {
  EMPTY_REQUIREMENT,
  INVITABLE_ROLES,
  OFFICIALS_LEAD_DAYS,
  addDays,
  dayOffset,
  eventLabel,
  eventTeamIds,
  inviteAt,
} from '@pumas/shared-contracts';
import type {
  PublicEventDto,
  EventDto,
  EventInput,
  EventSeriesDto,
  EventType,
  EventsQuery,
  FollowingSessionsDto,
  InvitableRole,
  InviteesMode,
  MatchEventDto,
  OfficialsOpeningDto,
  OfficialsRequirement,
  OtherEventDto,
  OtherEventTeamDto,
  SeriesOccurrence,
  TrainingEventDto,
  TrainingEventInput,
} from '@pumas/shared-contracts';
import {
  requirementParams,
  toRequirement,
  type RequirementColumns,
} from '../officials/requirement-rows';
import type { DueEvent } from '../attendance/attendance-repository';
import {
  nextInvitation,
  scheduleChanged,
} from '../attendance/event-attendance';
import { otherUpdateStatements } from './other-event-update';

/**
 * D1 access to the `events` table (events spec 2026-09-21) and to its 1:1
 * satellite `match_officials` (officials requirement, spec 2026-09-22;
 * validation of the officials facet, spec 2026-10-11 / DT-042). No personal
 * data except `validated_by` (a trace, never projected). The team scope is
 * resolved and applied by the caller (`routes/events.ts`), not here.
 */

/** `'all'` (bureau-admin) or the set of attached `team_id` (coach). */
export type TeamScope = 'all' | ReadonlySet<string>;

interface EventRow {
  id: string;
  /** `null` exactly for an « Autre » event. */
  team_id: string | null;
  type: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  meeting_at: string | null;
  location: string | null;
  notes: string | null;
  is_private: number;
  series_id: string | null;
  created_at: string;
  updated_at: string;
  invite_lead_days: number;
  invite_at: string | null;
  launched_at: string | null;
  reminder_at: string | null;
  reminder_sent_at: string | null;
  invitees_mode: string;
  invitees_frozen_at: string | null;
}

/** Who is invited to the event(s) being written, and how far ahead. */
export interface InvitationSeed {
  readonly leadDays: number;
  readonly mode: InviteesMode;
  readonly inviteeIds: readonly string[];
}

/**
 * Invitation part of an update: `leadDays` absent keeps the current one;
 * `notifiedAt`, the instant the invitees are told « modifié » (`null` when
 * they are not), settles a reminder the change makes due.
 */
export interface AttendanceUpdate {
  readonly leadDays: number | undefined;
  readonly resetResponses: boolean;
  readonly notifiedAt: string | null;
  /** Club local time of the write: a corrected past date unfreezes the list. */
  readonly nowLocal: string;
}

export interface MatchOfficialsRow extends RequirementColumns {
  event_id: string;
  locked_at: string | null;
  validated_at: string | null;
  validated_by: string | null;
  open_lead_days: number;
  opened_at: string | null;
}

/**
 * Officials data to write with a match: the requirement, and who validates it
 * (`null` = proposal copied from the team default, facet pending).
 */
export interface MatchOfficialsSeed {
  readonly requirement: OfficialsRequirement;
  readonly validatedBy: string | null;
  /** Of a validated facet (`0` = at once); absent -> 15. */
  readonly leadDays?: number;
}

/**
 * Proposal only; `validated_*` untouched (insert -> NULL). An existing row is
 * rewritten only while its facet is pending: a proposal racing a validation
 * never overwrites the validated requirement.
 */
const UPSERT_MATCH_OFFICIALS =
  'INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level) VALUES (?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET arbitres_count = excluded.arbitres_count, arbitres_min_level = excluded.arbitres_min_level, scoreurs_count = excluded.scoreurs_count, scoreurs_min_level = excluded.scoreurs_min_level WHERE match_officials.validated_at IS NULL';

/** Creation by an `officiel-admin`: born validated. */
const INSERT_MATCH_OFFICIALS_VALIDATED =
  "INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level, validated_at, validated_by, open_lead_days) VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?, ?)";

/** First validation only (pending and unlocked): `changes = 1` iff this call validated. */
const STAMP_MATCH_OFFICIALS_VALIDATION =
  "UPDATE match_officials SET validated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), validated_by = ? WHERE event_id = ? AND validated_at IS NULL AND locked_at IS NULL";

/** Requirement of an unlocked match: `changes = 0` iff locked or no row. */
const WRITE_MATCH_OFFICIALS_REQUIREMENT =
  'UPDATE match_officials SET arbitres_count = ?, arbitres_min_level = ?, scoreurs_count = ?, scoreurs_min_level = ? WHERE event_id = ? AND locked_at IS NULL';

/** Lead days of an unlocked match not open yet: once open, it stays as it is. */
const WRITE_MATCH_OFFICIALS_LEAD_DAYS =
  'UPDATE match_officials SET open_lead_days = ? WHERE event_id = ? AND opened_at IS NULL AND locked_at IS NULL';

/**
 * Outcome of `validateOfficials`: `first` = this call validated the facet,
 * `updated` = requirement edited (already validated), `locked` = nothing
 * written, `missing` = no officials row.
 */
export type ValidateOfficialsOutcome =
  'first' | 'updated' | 'locked' | 'missing';

/** Teams and invited roles of an « Autre » event. */
export interface OtherEventLinks {
  readonly teams: readonly OtherEventTeamDto[];
  readonly roles: readonly InvitableRole[];
}

const NO_LINKS: OtherEventLinks = { teams: [], roles: [] };

/** The teams and roles of several events, one statement each (ids as one JSON parameter). */
const SELECT_EVENT_TEAMS =
  'SELECT et.event_id, et.team_id, et.invitees_mode, t.name FROM event_teams et JOIN teams t ON t.id = et.team_id WHERE et.event_id IN (SELECT value FROM json_each(?))';
const SELECT_EVENT_ROLES =
  'SELECT event_id, role FROM event_roles WHERE event_id IN (SELECT value FROM json_each(?))';

const INSERT_EVENT_TEAMS =
  'INSERT INTO event_teams (event_id, team_id, invitees_mode) SELECT ?, value, ? FROM json_each(?)';
const INSERT_EVENT_ROLES =
  'INSERT INTO event_roles (event_id, role) SELECT ?, value FROM json_each(?)';
/** The selected players of an « Autre » event. */
const INSERT_PLAYER_INVITEES =
  'INSERT INTO event_invitees (event_id, user_id, as_player) SELECT ?, value, 1 FROM json_each(?)';

const byTeamName = new Intl.Collator('fr', { numeric: true });

/**
 * A match as read from the database, its opening settings included. The served
 * `MatchEventDto` may hide them (`eventForReader`): the rules that read them
 * take this type, so a served event cannot come back to them.
 */
export type StoredMatch = MatchEventDto & {
  readonly officialsOpening: OfficialsOpeningDto;
};

export type StoredEvent = StoredMatch | TrainingEventDto | OtherEventDto;

/** The opening date is computed from the start, never stored (DT-042). */
function toOfficialsOpening(
  startsAt: string,
  officials: MatchOfficialsRow | null,
): OfficialsOpeningDto {
  const leadDays = officials?.open_lead_days ?? OFFICIALS_LEAD_DAYS.default;
  return {
    leadDays,
    openAt: leadDays === 0 ? null : inviteAt(startsAt, leadDays),
    openedAt: officials?.opened_at ?? null,
  };
}

/**
 * A match without a satellite row reads as 0 x 0, unlocked, pending. `links`
 * only matters to an « Autre » event.
 */
export function toEventDto(
  row: EventRow,
  officials: MatchOfficialsRow | null,
  links: OtherEventLinks = NO_LINKS,
): StoredEvent {
  // An « Autre » event carries a mode per team: `selection` as soon as one is.
  const selection =
    row.type === 'autre'
      ? links.teams.some((team) => team.inviteesMode === 'selection')
      : row.invitees_mode === 'selection';
  const mode: InviteesMode = selection ? 'selection' : 'team';
  const base = {
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    meetingAt: row.meeting_at,
    location: row.location,
    notes: row.notes,
    isPrivate: row.is_private === 1,
    seriesId: row.series_id,
    invitation: {
      leadDays: row.invite_lead_days,
      inviteAt: row.invite_at ?? inviteAt(row.starts_at, row.invite_lead_days),
      launchedAt: row.launched_at,
      reminderAt: row.reminder_at,
      reminderSentAt: row.reminder_sent_at,
      mode,
      frozenAt: row.invitees_frozen_at,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.type === 'autre') {
    const other: OtherEventDto = {
      ...base,
      type: 'autre',
      title: row.title ?? '',
      teams: links.teams,
      roles: links.roles,
    };
    return other;
  }
  // The schema gives every match and training a team.
  const team = { teamId: row.team_id as string, title: row.title };
  if (row.type === 'match') {
    const match: StoredMatch = {
      ...base,
      ...team,
      type: 'match',
      officials: officials ? toRequirement(officials) : EMPTY_REQUIREMENT,
      locked: officials?.locked_at != null,
      lockedAt: officials?.locked_at ?? null,
      officialsValidatedAt: officials?.validated_at ?? null,
      officialsOpening: toOfficialsOpening(row.starts_at, officials),
    };
    return match;
  }
  const training: TrainingEventDto = {
    ...base,
    ...team,
    type: 'entrainement',
  };
  return training;
}

/**
 * All the sessions of a series in one statement, whatever their number (DT-053):
 * one JSON parameter instead of one query or one set of parameters per session.
 */
export const INSERT_EVENT_SERIES =
  "INSERT INTO events (id, series_id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes, is_private, invite_lead_days, invite_at, invitees_mode) SELECT json_extract(value, '$.id'), ?, ?, 'entrainement', ?, json_extract(value, '$.startsAt'), json_extract(value, '$.endsAt'), json_extract(value, '$.meetingAt'), ?, ?, ?, ?, json_extract(value, '$.inviteAt'), ? FROM json_each(?)";

/** The selected players of every session of a series, in one statement. */
export const INSERT_SERIES_INVITEES =
  "INSERT INTO event_invitees (event_id, user_id) SELECT json_extract(sessions.value, '$.id'), invitees.value FROM json_each(?) sessions, json_each(?) invitees";

const INSERT_EVENT_INVITEES =
  'INSERT INTO event_invitees (event_id, user_id) SELECT ?, value FROM json_each(?)';

/**
 * A session and the following ones, in one statement. Each one keeps its date;
 * end and meeting are rebuilt from a date modifier: a NULL modifier or time gives
 * a NULL meeting. A session whose invitation has not launched gets the new lead
 * days (its own when NULL) and the matching `invite_at`; a launched one keeps both.
 */
export const UPDATE_FOLLOWING_SESSIONS =
  "UPDATE events SET title = ?, starts_at = substr(starts_at, 1, 10) || 'T' || ?, ends_at = date(substr(starts_at, 1, 10), ?) || 'T' || ?, meeting_at = date(substr(starts_at, 1, 10), ?) || 'T' || ?, location = ?, notes = ?, is_private = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), invite_lead_days = CASE WHEN launched_at IS NULL THEN COALESCE(?, invite_lead_days) ELSE invite_lead_days END, invite_at = CASE WHEN launched_at IS NULL THEN date(substr(starts_at, 1, 10), '-' || COALESCE(?, invite_lead_days) || ' days') || 'T' || ? ELSE invite_at END WHERE series_id = ? AND starts_at >= ?";

/**
 * One event. The invitation columns are computed from the row as read; the
 * guards keep what a concurrent attendance pass wrote since: lead days and
 * `invite_at` once launched, `reminder_at` once launched since the read or
 * sent, `invitees_frozen_at` unless the team changes (a new team list
 * starts unfrozen and the pass freezes it again when started).
 */
export const UPDATE_EVENT =
  "UPDATE events SET team_id = ?, type = ?, title = ?, starts_at = ?, ends_at = ?, meeting_at = ?, location = ?, notes = ?, is_private = ?, series_id = ?, invite_lead_days = CASE WHEN launched_at IS NULL THEN ? ELSE invite_lead_days END, invite_at = CASE WHEN launched_at IS NULL THEN ? ELSE invite_at END, reminder_at = CASE WHEN launched_at IS ? AND reminder_sent_at IS NULL THEN ? ELSE reminder_at END, reminder_sent_at = CASE WHEN launched_at IS ? AND reminder_sent_at IS NULL THEN ? ELSE reminder_sent_at END, invitees_mode = ?, invitees_frozen_at = CASE WHEN ? = 1 THEN NULL ELSE invitees_frozen_at END, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?";

/**
 * Rows of an event held by accounts that no longer play its team: kept as
 * history while the event is frozen, dropped once it is upcoming again.
 */
const DELETE_FORMER_PLAYER_ROWS = `
DELETE FROM event_invitees
WHERE event_id = ?
  AND NOT EXISTS (
    SELECT 1 FROM events e
    JOIN user_played_teams upt ON upt.team_id = e.team_id
    JOIN user_roles r ON r.user_id = upt.user_id AND r.role = 'joueur'
    WHERE e.id = event_invitees.event_id AND upt.user_id = event_invitees.user_id)`;

/** The type stored in `events.type`. */
function eventTypeOf(type: string): EventType {
  return type === 'match' || type === 'autre' ? type : 'entrainement';
}

/** SQLite date modifier moving a date by `days`. */
function daysModifier(days: number): string {
  return `${days >= 0 ? '+' : ''}${days} days`;
}

/**
 * Sessions of a series from a start on, with the launched upcoming ones
 * flagged when at least one invitee holds a state (one statement).
 */
const SELECT_FOLLOWING_SUMMARY =
  'SELECT COUNT(*) AS n, MIN(starts_at) AS first_starts_at, MAX(starts_at) AS last_starts_at, MAX(launched_at IS NOT NULL AND starts_at > ? AND EXISTS (SELECT 1 FROM event_invitees ei WHERE ei.event_id = events.id AND ei.status IS NOT NULL)) AS has_statuses FROM events WHERE series_id = ? AND starts_at >= ?';

/** Launched sessions of a series from a start on that have not started. */
const SELECT_LAUNCHED_FOLLOWING =
  'SELECT id, team_id, type, starts_at, ends_at, meeting_at, location, launched_at, reminder_sent_at FROM events WHERE series_id = ? AND starts_at >= ? AND launched_at IS NOT NULL AND starts_at > ? ORDER BY starts_at, id';

/** Ids of the sessions of a series from a date (`YYYY-MM-DD`) or an instant on. */
const SELECT_SERIES_SESSION_IDS =
  'SELECT id FROM events WHERE series_id = ? AND starts_at >= ?';

interface LaunchedSessionRow {
  id: string;
  team_id: string;
  type: string;
  starts_at: string;
  ends_at: string;
  meeting_at: string | null;
  location: string | null;
  launched_at: string;
  reminder_sent_at: string | null;
}

/** A launched session whose start, end, meeting or place is about to change; `startsAt` is the new start. */
export interface ChangingSession extends DueEvent {
  readonly launchedAt: string;
  readonly reminderSent: boolean;
}

type FollowingInput = TrainingEventInput & { readonly isPrivate: boolean };

/**
 * Schedule a session of `date` gets from `updateFollowing`: same day offsets
 * as the edited session (mirror of `UPDATE_FOLLOWING_SESSIONS`).
 */
function followingSchedule(
  date: string,
  input: FollowingInput,
): Pick<EventDto, 'startsAt' | 'endsAt' | 'meetingAt' | 'location'> {
  const startDate = input.startsAt.slice(0, 10);
  const shifted = (moment: string) =>
    `${addDays(date, dayOffset(startDate, moment.slice(0, 10)))}${moment.slice(10)}`;
  return {
    startsAt: `${date}${input.startsAt.slice(10)}`,
    endsAt: shifted(input.endsAt),
    meetingAt: input.meetingAt === null ? null : shifted(input.meetingAt),
    location: input.location,
  };
}

/**
 * Public showcase listing (DT-051): non-private events of the window, with the
 * team name, or the team names of an « Autre » event (which has no `team_id`).
 */
const SELECT_PUBLIC_EVENTS =
  'SELECT e.id, e.type, e.title, e.starts_at, e.ends_at, e.location, t.name AS team_name, (SELECT json_group_array(ot.name) FROM event_teams et JOIN teams ot ON ot.id = et.team_id WHERE et.event_id = e.id) AS other_team_names FROM events e LEFT JOIN teams t ON t.id = e.team_id WHERE e.is_private = 0 AND e.starts_at >= ? AND e.starts_at <= ? ORDER BY e.starts_at, t.name, e.id';

export interface PublicEventRow {
  id: string;
  type: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  location: string | null;
  /** `null` on an « Autre » event. */
  team_name: string | null;
  /** JSON array, read on an « Autre » event only. */
  other_team_names?: string;
}

/**
 * Anonymous projection: exactly the seven `PublicEventDto` fields, plus
 * `teamNames` on an « Autre » event. Invited roles are never read.
 */
export function toPublicEventDto(row: PublicEventRow): PublicEventDto {
  const type = eventTypeOf(row.type);
  const teamNames =
    type === 'autre'
      ? (JSON.parse(row.other_team_names ?? '[]') as string[]).sort((a, b) =>
          byTeamName.compare(a, b),
        )
      : null;
  const teamName = teamNames?.join(', ') ?? (row.team_name as string);
  return {
    id: row.id,
    type,
    title: eventLabel({ type, title: row.title }, teamName),
    teamName,
    ...(teamNames ? { teamNames } : {}),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    location: row.location,
  };
}

export class EventRepository {
  constructor(private readonly db: D1Database) {}

  private officialsStatement(id: string, seed: MatchOfficialsSeed) {
    return seed.validatedBy === null
      ? this.db
          .prepare(UPSERT_MATCH_OFFICIALS)
          .bind(id, ...requirementParams(seed.requirement))
      : this.db
          .prepare(INSERT_MATCH_OFFICIALS_VALIDATED)
          .bind(
            id,
            ...requirementParams(seed.requirement),
            seed.validatedBy,
            seed.leadDays ?? OFFICIALS_LEAD_DAYS.default,
          );
  }

  async create(
    input: EventInput,
    seed: MatchOfficialsSeed | null,
    invitation: InvitationSeed,
  ): Promise<StoredEvent> {
    if (input.type === 'match' && !seed)
      throw new Error('A match needs an officials seed');
    const id = crypto.randomUUID();
    const other = input.type === 'autre';
    const statements = [
      this.db
        .prepare(
          'INSERT INTO events (id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes, is_private, invite_lead_days, invite_at, invitees_mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
          id,
          other ? null : input.teamId,
          input.type,
          input.title,
          input.startsAt,
          input.endsAt,
          input.meetingAt,
          input.location,
          input.notes,
          (input.isPrivate ?? false) ? 1 : 0,
          invitation.leadDays,
          inviteAt(input.startsAt, invitation.leadDays),
          other ? 'team' : invitation.mode,
        ),
    ];
    if (other)
      statements.push(
        this.db
          .prepare(INSERT_EVENT_TEAMS)
          .bind(id, invitation.mode, JSON.stringify(input.teamIds)),
        this.db
          .prepare(INSERT_EVENT_ROLES)
          .bind(id, JSON.stringify(input.roles)),
      );
    if (invitation.mode === 'selection' && invitation.inviteeIds.length > 0)
      statements.push(
        this.db
          .prepare(other ? INSERT_PLAYER_INVITEES : INSERT_EVENT_INVITEES)
          .bind(id, JSON.stringify(invitation.inviteeIds)),
      );
    if (input.type === 'match' && seed)
      statements.push(this.officialsStatement(id, seed));
    await this.db.batch(statements);
    const created = await this.findById(id);
    if (!created) throw new Error('Event creation failed: row not found');
    return created;
  }

  /** Atomic: a single statement writes every session. `occurrences` is never empty. */
  async createSeries(
    input: TrainingEventInput,
    occurrences: readonly SeriesOccurrence[],
    invitation: InvitationSeed,
  ): Promise<EventSeriesDto> {
    const seriesId = crypto.randomUUID();
    const sessions = JSON.stringify(
      occurrences.map((occurrence) => ({
        id: crypto.randomUUID(),
        inviteAt: inviteAt(occurrence.startsAt, invitation.leadDays),
        ...occurrence,
      })),
    );
    const statements = [
      this.db
        .prepare(INSERT_EVENT_SERIES)
        .bind(
          seriesId,
          input.teamId,
          input.title,
          input.location,
          input.notes,
          (input.isPrivate ?? false) ? 1 : 0,
          invitation.leadDays,
          invitation.mode,
          sessions,
        ),
    ];
    if (invitation.mode === 'selection' && invitation.inviteeIds.length > 0)
      statements.push(
        this.db
          .prepare(INSERT_SERIES_INVITEES)
          .bind(sessions, JSON.stringify(invitation.inviteeIds)),
      );
    await this.db.batch(statements);
    return {
      seriesId,
      count: occurrences.length,
      firstStartsAt: occurrences[0].startsAt,
      lastStartsAt: occurrences[occurrences.length - 1].startsAt,
    };
  }

  /** Sessions of the series from `fromStartsAt` on (the session itself included). */
  async followingSessions(
    seriesId: string,
    fromStartsAt: string,
    nowLocal: string,
  ): Promise<FollowingSessionsDto> {
    const row = await this.db
      .prepare(SELECT_FOLLOWING_SUMMARY)
      .bind(nowLocal, seriesId, fromStartsAt)
      .first<{
        n: number;
        first_starts_at: string | null;
        last_starts_at: string | null;
        has_statuses: number | null;
      }>();
    return {
      count: row?.n ?? 0,
      firstStartsAt: row?.first_starts_at ?? fromStartsAt,
      lastStartsAt: row?.last_starts_at ?? fromStartsAt,
      hasStatuses: row?.has_statuses === 1,
    };
  }

  /** Ids of the sessions of the series starting from `from` (a date or an instant) on (one read). */
  async seriesSessionIds(seriesId: string, from: string): Promise<string[]> {
    const { results } = await this.db
      .prepare(SELECT_SERIES_SESSION_IDS)
      .bind(seriesId, from)
      .all<{ id: string }>();
    return results.map((r) => r.id);
  }

  /** Launched sessions of the series from `fromStartsAt` on that have not started (one read). */
  async launchedFollowing(
    seriesId: string,
    fromStartsAt: string,
    nowLocal: string,
  ): Promise<DueEvent[]> {
    return (
      await this.launchedFollowingRows(seriesId, fromStartsAt, nowLocal)
    ).map((r) => ({
      id: r.id,
      teamId: r.team_id,
      type: eventTypeOf(r.type),
      startsAt: r.starts_at,
    }));
  }

  /**
   * Launched upcoming sessions whose start, end, meeting or place
   * `updateFollowing(…, input)` is about to change and that will still be
   * upcoming (one read, before the write).
   */
  async changingSessions(
    seriesId: string,
    fromStartsAt: string,
    input: FollowingInput,
    nowLocal: string,
  ): Promise<ChangingSession[]> {
    const sessions: ChangingSession[] = [];
    for (const row of await this.launchedFollowingRows(
      seriesId,
      fromStartsAt,
      nowLocal,
    )) {
      const next = followingSchedule(row.starts_at.slice(0, 10), input);
      const before = {
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        meetingAt: row.meeting_at,
        location: row.location,
      };
      if (!scheduleChanged(before, next) || next.startsAt <= nowLocal) continue;
      sessions.push({
        id: row.id,
        teamId: row.team_id,
        type: eventTypeOf(row.type),
        startsAt: next.startsAt,
        launchedAt: row.launched_at,
        reminderSent: row.reminder_sent_at !== null,
      });
    }
    return sessions;
  }

  private async launchedFollowingRows(
    seriesId: string,
    fromStartsAt: string,
    nowLocal: string,
  ): Promise<LaunchedSessionRow[]> {
    const { results } = await this.db
      .prepare(SELECT_LAUNCHED_FOLLOWING)
      .bind(seriesId, fromStartsAt, nowLocal)
      .all<LaunchedSessionRow>();
    return results;
  }

  /**
   * Applies the times and texts of `input` to the session of `fromStartsAt` and
   * the following ones; each keeps its date, individual edits are overwritten.
   * Returns the number of sessions written.
   */
  async updateFollowing(
    seriesId: string,
    fromStartsAt: string,
    input: FollowingInput,
    leadDays: number | undefined,
  ): Promise<number> {
    const { meta } = await this.updateFollowingStatement(
      seriesId,
      fromStartsAt,
      input,
      leadDays,
    ).run();
    return meta.changes;
  }

  /** The statement of `updateFollowing`, for a caller batching it with others. */
  updateFollowingStatement(
    seriesId: string,
    fromStartsAt: string,
    input: FollowingInput,
    leadDays: number | undefined,
  ): D1PreparedStatement {
    const startDate = input.startsAt.slice(0, 10);
    const gap = (moment: string) =>
      daysModifier(dayOffset(startDate, moment.slice(0, 10)));
    return this.db
      .prepare(UPDATE_FOLLOWING_SESSIONS)
      .bind(
        input.title,
        input.startsAt.slice(11),
        gap(input.endsAt),
        input.endsAt.slice(11),
        input.meetingAt === null ? null : gap(input.meetingAt),
        input.meetingAt === null ? null : input.meetingAt.slice(11),
        input.location,
        input.notes,
        input.isPrivate ? 1 : 0,
        leadDays ?? null,
        leadDays ?? null,
        input.startsAt.slice(11),
        seriesId,
        fromStartsAt,
      );
  }

  /** Deletes the session of `fromStartsAt` and the following ones; returns how many. */
  async deleteFollowing(
    seriesId: string,
    fromStartsAt: string,
  ): Promise<number> {
    const { meta } = await this.db
      .prepare('DELETE FROM events WHERE series_id = ? AND starts_at >= ?')
      .bind(seriesId, fromStartsAt)
      .run();
    return meta.changes;
  }

  /** Teams and roles of the « Autre » events among `rows`; no read without one. */
  private async linksOf(
    rows: readonly EventRow[],
  ): Promise<ReadonlyMap<string, OtherEventLinks>> {
    const ids = rows.filter((r) => r.type === 'autre').map((r) => r.id);
    if (ids.length === 0) return new Map();
    const [{ results: teams }, { results: roles }] = await Promise.all([
      this.db.prepare(SELECT_EVENT_TEAMS).bind(JSON.stringify(ids)).all<{
        event_id: string;
        team_id: string;
        invitees_mode: string;
        name: string;
      }>(),
      this.db
        .prepare(SELECT_EVENT_ROLES)
        .bind(JSON.stringify(ids))
        .all<{ event_id: string; role: string }>(),
    ]);
    return new Map(
      ids.map((id) => [
        id,
        {
          teams: teams
            .filter((t) => t.event_id === id)
            .map((t): OtherEventTeamDto => ({
              id: t.team_id,
              name: t.name,
              inviteesMode:
                t.invitees_mode === 'selection' ? 'selection' : 'team',
            }))
            .sort((a, b) => byTeamName.compare(a.name, b.name)),
          // In the order of the contract, whatever the order of the rows.
          roles: INVITABLE_ROLES.filter((role) =>
            roles.some((r) => r.event_id === id && r.role === role),
          ),
        },
      ]),
    );
  }

  async findById(id: string): Promise<StoredEvent | null> {
    const row = await this.db
      .prepare('SELECT * FROM events WHERE id = ?')
      .bind(id)
      .first<EventRow>();
    if (!row) return null;
    const officials =
      row.type === 'match'
        ? await this.db
            .prepare('SELECT * FROM match_officials WHERE event_id = ?')
            .bind(id)
            .first<MatchOfficialsRow>()
        : null;
    return toEventDto(row, officials, (await this.linksOf([row])).get(id));
  }

  /** Window `[from 00:00, to 23:59]`, then team / type filters. The scope is applied by the caller (`access.ts`). */
  async list(query: EventsQuery): Promise<StoredEvent[]> {
    const [{ results }, { results: officialsRows }] = await Promise.all([
      this.db
        .prepare(
          'SELECT * FROM events WHERE starts_at >= ? AND starts_at <= ? ORDER BY starts_at, id',
        )
        .bind(`${query.from}T00:00`, `${query.to}T23:59`)
        .all<EventRow>(),
      this.db.prepare('SELECT * FROM match_officials').all<MatchOfficialsRow>(),
    ]);
    const officialsBy = new Map(officialsRows.map((r) => [r.event_id, r]));
    const { teamId, type } = query;
    // The teams of an « Autre » event are only known once its links are read.
    const rows = results
      .filter((r) => !teamId || r.type === 'autre' || r.team_id === teamId)
      .filter((r) => !type || r.type === type);
    const links = await this.linksOf(rows);
    const events = rows.map((r) =>
      toEventDto(r, officialsBy.get(r.id) ?? null, links.get(r.id)),
    );
    return teamId
      ? events.filter((event) => eventTeamIds(event).includes(teamId))
      : events;
  }

  /** Public events starting in `[from, to]` (club time), sorted by start then team name. */
  async listPublic(from: string, to: string): Promise<PublicEventDto[]> {
    const { results } = await this.db
      .prepare(SELECT_PUBLIC_EVENTS)
      .bind(from, to)
      .all<PublicEventRow>();
    return results.map(toPublicEventDto);
  }

  /**
   * `proposal` non-null: writes the team proposal of a pending facet
   * (training -> match: new pending row; team change of a pending match:
   * refreshed proposal), never over an already validated requirement.
   * `proposal` null on a match: satellite untouched.
   */
  async update(
    id: string,
    input: EventInput,
    proposal: OfficialsRequirement | null,
    attendance: AttendanceUpdate,
  ): Promise<StoredEvent | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    // Starting or ending as « Autre »: teams and roles are handled one by one,
    // never as « the team changed ».
    const other = existing.type === 'autre' || input.type === 'autre';
    const teamId = input.type === 'autre' ? null : input.teamId;
    const teamChanged = !other && eventTeamIds(existing)[0] !== teamId;
    // A session changing team or type leaves its series (DF-016).
    const seriesId =
      !teamChanged && existing.type === input.type ? existing.seriesId : null;
    const next = nextInvitation(
      existing.invitation,
      input.startsAt,
      attendance.leadDays,
      {
        teamChanged,
        notifiedAt: attendance.notifiedAt,
        nowLocal: attendance.nowLocal,
      },
    );
    // Only an unfreeze decided on what was read: a pass freezing in between
    // keeps its freeze.
    const unfreeze =
      teamChanged ||
      (existing.invitation.frozenAt !== null && next.frozenAt === null);
    // « Autre » carries its modes per team; a team it keeps brings its own.
    const mode: InviteesMode =
      input.type === 'autre'
        ? 'team'
        : existing.type === 'autre'
          ? (existing.teams.find((t) => t.id === teamId)?.inviteesMode ??
            'team')
          : next.mode;
    const statements = [
      this.db
        .prepare(UPDATE_EVENT)
        .bind(
          teamId,
          input.type,
          input.title,
          input.startsAt,
          input.endsAt,
          input.meetingAt,
          input.location,
          input.notes,
          (input.isPrivate ?? existing.isPrivate) ? 1 : 0,
          seriesId,
          next.leadDays,
          next.inviteAt,
          existing.invitation.launchedAt,
          next.reminderAt,
          existing.invitation.launchedAt,
          next.reminderSentAt,
          mode,
          unfreeze ? 1 : 0,
          id,
        ),
    ];
    if (teamChanged)
      statements.push(
        this.db
          .prepare('DELETE FROM event_invitees WHERE event_id = ?')
          .bind(id),
      );
    else if (attendance.resetResponses)
      statements.push(
        this.db
          .prepare(
            "UPDATE event_invitees SET status = NULL, set_by_coach = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE event_id = ?",
          )
          .bind(id),
      );
    if (other)
      statements.push(
        ...otherUpdateStatements(this.db, existing, input, {
          frozen: existing.invitation.frozenAt !== null && !unfreeze,
          upcoming: input.startsAt > attendance.nowLocal,
          teamMode: mode,
        }),
      );
    // A frozen event moved ahead: its list designates current players again.
    if (
      !other &&
      !teamChanged &&
      existing.invitation.frozenAt !== null &&
      input.startsAt > attendance.nowLocal
    )
      statements.push(this.db.prepare(DELETE_FORMER_PLAYER_ROWS).bind(id));
    if (input.type === 'match') {
      if (proposal)
        statements.push(
          this.db
            .prepare(UPSERT_MATCH_OFFICIALS)
            .bind(id, ...requirementParams(proposal)),
        );
    } else if (existing.type === 'match') {
      // A match turned into a training loses its requirement AND the officials' responses.
      statements.push(
        this.db
          .prepare('DELETE FROM event_official_responses WHERE event_id = ?')
          .bind(id),
        this.db
          .prepare('DELETE FROM match_officials WHERE event_id = ?')
          .bind(id),
      );
    }
    await this.db.batch(statements);
    return this.findById(id);
  }

  /**
   * Decided atomically in one batch (D1 transaction), from `meta.changes`:
   * stamps the validation only if still pending (the first validator stays
   * the trace, never re-stamped), and writes the requirement only if
   * unlocked. `leadDays`, when given, is written while the match is not open.
   */
  async validateOfficials(
    id: string,
    requirement: OfficialsRequirement,
    userId: string,
    leadDays?: number,
  ): Promise<ValidateOfficialsOutcome> {
    const [stamp, write] = await this.db.batch([
      this.db.prepare(STAMP_MATCH_OFFICIALS_VALIDATION).bind(userId, id),
      this.db
        .prepare(WRITE_MATCH_OFFICIALS_REQUIREMENT)
        .bind(...requirementParams(requirement), id),
      ...(leadDays === undefined
        ? []
        : [
            this.db.prepare(WRITE_MATCH_OFFICIALS_LEAD_DAYS).bind(leadDays, id),
          ]),
    ]);
    if (write.meta.changes > 0)
      return stamp.meta.changes > 0 ? 'first' : 'updated';
    const row = await this.db
      .prepare('SELECT * FROM match_officials WHERE event_id = ?')
      .bind(id)
      .first<MatchOfficialsRow>();
    return row ? 'locked' : 'missing';
  }

  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
    return true;
  }
}
