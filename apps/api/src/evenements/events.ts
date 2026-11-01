import {
  EMPTY_REQUIREMENT,
  dayOffset,
  eventLabel,
} from '@pumas/shared-contracts';
import type {
  PublicEventDto,
  EventDto,
  EventInput,
  EventSeriesDto,
  EventsQuery,
  FollowingSessionsDto,
  MatchEventDto,
  OfficialsRequirement,
  SeriesOccurrence,
  TrainingEventDto,
  TrainingEventInput,
} from '@pumas/shared-contracts';
import {
  requirementParams,
  toRequirement,
  type RequirementColumns,
} from '../officials/requirement-rows';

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
  team_id: string;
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
}

export interface MatchOfficialsRow extends RequirementColumns {
  event_id: string;
  locked_at: string | null;
  validated_at: string | null;
  validated_by: string | null;
}

/**
 * Officials data to write with a match: the requirement, and who validates it
 * (`null` = proposal copied from the team default, facet pending).
 */
export interface MatchOfficialsSeed {
  readonly requirement: OfficialsRequirement;
  readonly validatedBy: string | null;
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
  "INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level, validated_at, validated_by) VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?)";

/** First validation only (pending and unlocked): `changes = 1` iff this call validated. */
const STAMP_MATCH_OFFICIALS_VALIDATION =
  "UPDATE match_officials SET validated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), validated_by = ? WHERE event_id = ? AND validated_at IS NULL AND locked_at IS NULL";

/** Requirement of an unlocked match: `changes = 0` iff locked or no row. */
const WRITE_MATCH_OFFICIALS_REQUIREMENT =
  'UPDATE match_officials SET arbitres_count = ?, arbitres_min_level = ?, scoreurs_count = ?, scoreurs_min_level = ? WHERE event_id = ? AND locked_at IS NULL';

/**
 * Outcome of `validateOfficials`: `first` = this call validated the facet,
 * `updated` = requirement edited (already validated), `locked` = nothing
 * written, `missing` = no officials row.
 */
export type ValidateOfficialsOutcome =
  'first' | 'updated' | 'locked' | 'missing';

/** A match without a satellite row reads as 0 x 0, unlocked, pending. */
export function toEventDto(
  row: EventRow,
  officials: MatchOfficialsRow | null,
): EventDto {
  const base = {
    id: row.id,
    teamId: row.team_id,
    title: row.title,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    meetingAt: row.meeting_at,
    location: row.location,
    notes: row.notes,
    isPrivate: row.is_private === 1,
    seriesId: row.series_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.type === 'match') {
    const match: MatchEventDto = {
      ...base,
      type: 'match',
      officials: officials ? toRequirement(officials) : EMPTY_REQUIREMENT,
      locked: officials?.locked_at != null,
      lockedAt: officials?.locked_at ?? null,
      officialsValidatedAt: officials?.validated_at ?? null,
    };
    return match;
  }
  const training: TrainingEventDto = { ...base, type: 'entrainement' };
  return training;
}

/**
 * All the sessions of a series in one statement, whatever their number (DT-052):
 * one JSON parameter instead of one query or one set of parameters per session.
 */
export const INSERT_EVENT_SERIES =
  "INSERT INTO events (id, series_id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes, is_private) SELECT json_extract(value, '$.id'), ?, ?, 'entrainement', ?, json_extract(value, '$.startsAt'), json_extract(value, '$.endsAt'), json_extract(value, '$.meetingAt'), ?, ?, ? FROM json_each(?)";

/**
 * A session and the following ones, in one statement. Each one keeps its date;
 * end and meeting are rebuilt from a date modifier: a NULL modifier or time gives
 * a NULL meeting.
 */
export const UPDATE_FOLLOWING_SESSIONS =
  "UPDATE events SET title = ?, starts_at = substr(starts_at, 1, 10) || 'T' || ?, ends_at = date(substr(starts_at, 1, 10), ?) || 'T' || ?, meeting_at = date(substr(starts_at, 1, 10), ?) || 'T' || ?, location = ?, notes = ?, is_private = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE series_id = ? AND starts_at >= ?";

/** SQLite date modifier moving a date by `days`. */
function daysModifier(days: number): string {
  return `${days >= 0 ? '+' : ''}${days} days`;
}

/** Public showcase listing (DT-051): non-private events of the window, with the team name. */
const SELECT_PUBLIC_EVENTS =
  'SELECT e.id, e.type, e.title, e.starts_at, e.ends_at, e.location, t.name AS team_name FROM events e JOIN teams t ON t.id = e.team_id WHERE e.is_private = 0 AND e.starts_at >= ? AND e.starts_at <= ? ORDER BY e.starts_at, t.name, e.id';

export interface PublicEventRow {
  id: string;
  type: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  location: string | null;
  team_name: string;
}

/** Anonymous projection: exactly the seven `PublicEventDto` fields. */
export function toPublicEventDto(row: PublicEventRow): PublicEventDto {
  const type = row.type === 'match' ? 'match' : 'entrainement';
  return {
    id: row.id,
    type,
    title: eventLabel({ type, title: row.title }, row.team_name),
    teamName: row.team_name,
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
          .bind(id, ...requirementParams(seed.requirement), seed.validatedBy);
  }

  async create(
    input: EventInput,
    seed: MatchOfficialsSeed | null,
  ): Promise<EventDto> {
    if (input.type === 'match' && !seed)
      throw new Error('A match needs an officials seed');
    const id = crypto.randomUUID();
    const statements = [
      this.db
        .prepare(
          'INSERT INTO events (id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes, is_private) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
          id,
          input.teamId,
          input.type,
          input.title,
          input.startsAt,
          input.endsAt,
          input.meetingAt,
          input.location,
          input.notes,
          (input.isPrivate ?? false) ? 1 : 0,
        ),
    ];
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
  ): Promise<EventSeriesDto> {
    const seriesId = crypto.randomUUID();
    await this.db
      .prepare(INSERT_EVENT_SERIES)
      .bind(
        seriesId,
        input.teamId,
        input.title,
        input.location,
        input.notes,
        (input.isPrivate ?? false) ? 1 : 0,
        JSON.stringify(
          occurrences.map((occurrence) => ({
            id: crypto.randomUUID(),
            ...occurrence,
          })),
        ),
      )
      .run();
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
  ): Promise<FollowingSessionsDto> {
    const row = await this.db
      .prepare(
        'SELECT COUNT(*) AS n, MIN(starts_at) AS first_starts_at, MAX(starts_at) AS last_starts_at FROM events WHERE series_id = ? AND starts_at >= ?',
      )
      .bind(seriesId, fromStartsAt)
      .first<{
        n: number;
        first_starts_at: string | null;
        last_starts_at: string | null;
      }>();
    return {
      count: row?.n ?? 0,
      firstStartsAt: row?.first_starts_at ?? fromStartsAt,
      lastStartsAt: row?.last_starts_at ?? fromStartsAt,
    };
  }

  /**
   * Applies the times and texts of `input` to the session of `fromStartsAt` and
   * the following ones; each keeps its date, individual edits are overwritten.
   * Returns the number of sessions written.
   */
  async updateFollowing(
    seriesId: string,
    fromStartsAt: string,
    input: Required<TrainingEventInput>,
  ): Promise<number> {
    const startDate = input.startsAt.slice(0, 10);
    const gap = (moment: string) =>
      daysModifier(dayOffset(startDate, moment.slice(0, 10)));
    const { meta } = await this.db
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
        seriesId,
        fromStartsAt,
      )
      .run();
    return meta.changes;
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

  async findById(id: string): Promise<EventDto | null> {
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
    return toEventDto(row, officials);
  }

  /** Window `[from 00:00, to 23:59]`, then team / type filters. The scope is applied by the caller (`access.ts`). */
  async list(query: EventsQuery): Promise<EventDto[]> {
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
    return results
      .filter((r) => !query.teamId || r.team_id === query.teamId)
      .filter((r) => !query.type || r.type === query.type)
      .map((r) => toEventDto(r, officialsBy.get(r.id) ?? null));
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
  ): Promise<EventDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    // A session changing team or type leaves its series (DF-015).
    const seriesId =
      existing.teamId === input.teamId && existing.type === input.type
        ? existing.seriesId
        : null;
    const statements = [
      this.db
        .prepare(
          "UPDATE events SET team_id = ?, type = ?, title = ?, starts_at = ?, ends_at = ?, meeting_at = ?, location = ?, notes = ?, is_private = ?, series_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
        )
        .bind(
          input.teamId,
          input.type,
          input.title,
          input.startsAt,
          input.endsAt,
          input.meetingAt,
          input.location,
          input.notes,
          (input.isPrivate ?? existing.isPrivate) ? 1 : 0,
          seriesId,
          id,
        ),
    ];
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
   * unlocked.
   */
  async validateOfficials(
    id: string,
    requirement: OfficialsRequirement,
    userId: string,
  ): Promise<ValidateOfficialsOutcome> {
    const [stamp, write] = await this.db.batch([
      this.db.prepare(STAMP_MATCH_OFFICIALS_VALIDATION).bind(userId, id),
      this.db
        .prepare(WRITE_MATCH_OFFICIALS_REQUIREMENT)
        .bind(...requirementParams(requirement), id),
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
