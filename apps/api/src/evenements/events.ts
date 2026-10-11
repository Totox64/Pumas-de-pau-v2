import { EMPTY_REQUIREMENT } from '@pumas/shared-contracts';
import type {
  EventDto,
  EventInput,
  EventsQuery,
  MatchEventDto,
  OfficialsRequirement,
  TrainingEventDto,
} from '@pumas/shared-contracts';
import {
  requirementParams,
  toRequirement,
  type RequirementColumns,
} from '../officiels/requirement-rows';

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

/** Requirement only; `validated_*` untouched (insert -> NULL, update -> kept). */
const UPSERT_MATCH_OFFICIALS =
  'INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level) VALUES (?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET arbitres_count = excluded.arbitres_count, arbitres_min_level = excluded.arbitres_min_level, scoreurs_count = excluded.scoreurs_count, scoreurs_min_level = excluded.scoreurs_min_level';

/** Creation by an `officiel-admin`: born validated. */
const INSERT_MATCH_OFFICIALS_VALIDATED =
  "INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level, validated_at, validated_by) VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?)";

/** Validation (first call) or later edit: the first validator stays the trace. */
const VALIDATE_MATCH_OFFICIALS =
  "UPDATE match_officials SET arbitres_count = ?, arbitres_min_level = ?, scoreurs_count = ?, scoreurs_min_level = ?, validated_at = COALESCE(validated_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), validated_by = COALESCE(validated_by, ?) WHERE event_id = ?";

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
          'INSERT INTO events (id, team_id, type, title, starts_at, ends_at, meeting_at, location, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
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
        ),
    ];
    if (input.type === 'match' && seed)
      statements.push(this.officialsStatement(id, seed));
    await this.db.batch(statements);
    const created = await this.findById(id);
    if (!created) throw new Error('Event creation failed: row not found');
    return created;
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

  /**
   * `seed` non-null: (re)writes the requirement without touching an existing
   * validation (training -> match: new pending row; team change of a pending
   * match: refreshed proposal). `seed` null on a match: satellite untouched.
   */
  async update(
    id: string,
    input: EventInput,
    seed: MatchOfficialsSeed | null,
  ): Promise<EventDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const statements = [
      this.db
        .prepare(
          "UPDATE events SET team_id = ?, type = ?, title = ?, starts_at = ?, ends_at = ?, meeting_at = ?, location = ?, notes = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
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
          id,
        ),
    ];
    if (input.type === 'match') {
      if (seed)
        statements.push(
          this.db
            .prepare(UPSERT_MATCH_OFFICIALS)
            .bind(id, ...requirementParams(seed.requirement)),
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

  /** Writes the requirement; stamps the validation only if still pending. */
  async validateOfficials(
    id: string,
    requirement: OfficialsRequirement,
    userId: string,
  ): Promise<void> {
    await this.db
      .prepare(VALIDATE_MATCH_OFFICIALS)
      .bind(...requirementParams(requirement), userId, id)
      .run();
  }

  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
    return true;
  }
}
