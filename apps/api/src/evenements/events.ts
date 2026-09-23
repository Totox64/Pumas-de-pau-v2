import { EMPTY_REQUIREMENT } from '@pumas/shared-contracts';
import type {
  EventDto,
  EventInput,
  EventsQuery,
  MatchEventDto,
  TrainingEventDto,
} from '@pumas/shared-contracts';
import {
  requirementParams,
  toRequirement,
  type RequirementColumns,
} from '../officiels/requirement-rows';

/**
 * Accès à la table `events` de D1 (spec événements 2026-09-21) et à son
 * satellite `match_officials` (besoin en officiels, spec 2026-09-22). Aucune
 * donnée personnelle. Le périmètre (`TeamScope`) est résolu et appliqué par
 * l'appelant (`routes/events.ts`), pas ici.
 */

/** `'all'` (bureau-admin) ou l'ensemble des `team_id` rattachés (coach). */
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
}

const UPSERT_MATCH_OFFICIALS =
  'INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level) VALUES (?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET arbitres_count = excluded.arbitres_count, arbitres_min_level = excluded.arbitres_min_level, scoreurs_count = excluded.scoreurs_count, scoreurs_min_level = excluded.scoreurs_min_level';

/** Un match sans ligne satellite (données antérieures à 0006) se lit à 0 × 0, non verrouillé. */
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
    };
    return match;
  }
  const training: TrainingEventDto = { ...base, type: 'entrainement' };
  return training;
}

export class EventRepository {
  constructor(private readonly db: D1Database) {}

  async create(input: EventInput): Promise<EventDto> {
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
    if (input.type === 'match')
      statements.push(
        this.db
          .prepare(UPSERT_MATCH_OFFICIALS)
          .bind(id, ...requirementParams(input.officials)),
      );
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

  /** Fenêtre `[from 00:00, to 23:59]` puis filtres équipe / type. Le périmètre est appliqué par l'appelant (`access.ts`). */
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

  async update(id: string, input: EventInput): Promise<EventDto | null> {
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
      statements.push(
        this.db
          .prepare(UPSERT_MATCH_OFFICIALS)
          .bind(id, ...requirementParams(input.officials)),
      );
    } else if (existing.type === 'match') {
      // Un match qui devient entraînement perd son besoin ET les réponses des officiels.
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

  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
    return true;
  }
}
