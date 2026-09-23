import type {
  EventDto,
  EventInput,
  EventsQuery,
  EventType,
} from '@pumas/shared-contracts';

/**
 * Accès à la table `events` de D1 (spec événements 2026-09-21). Aucune
 * donnée personnelle. Le périmètre (`TeamScope`) est résolu en amont par
 * `scope.ts` et appliqué ici en mémoire sur la fenêtre chargée : volumétrie
 * club (quelques centaines d'événements par saison), requête SQL unique et
 * stable, reconnue par le fake D1.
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

export function toEventDto(row: EventRow): EventDto {
  return {
    id: row.id,
    teamId: row.team_id,
    type: row.type as EventType,
    title: row.title,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    meetingAt: row.meeting_at,
    location: row.location,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } as EventDto;
}

export class EventRepository {
  constructor(private readonly db: D1Database) {}

  async create(input: EventInput): Promise<EventDto> {
    const id = crypto.randomUUID();
    await this.db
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
      )
      .run();
    const created = await this.findById(id);
    if (!created) throw new Error('Event creation failed: row not found');
    return created;
  }

  async findById(id: string): Promise<EventDto | null> {
    const row = await this.db
      .prepare('SELECT * FROM events WHERE id = ?')
      .bind(id)
      .first<EventRow>();
    return row ? toEventDto(row) : null;
  }

  /** Fenêtre `[from 00:00, to 23:59]` (inclusive), puis filtres périmètre / équipe / type. */
  async list(query: EventsQuery, scope: TeamScope): Promise<EventDto[]> {
    const { results } = await this.db
      .prepare(
        'SELECT * FROM events WHERE starts_at >= ? AND starts_at <= ? ORDER BY starts_at, id',
      )
      .bind(`${query.from}T00:00`, `${query.to}T23:59`)
      .all<EventRow>();
    return results
      .filter((r) => scope === 'all' || scope.has(r.team_id))
      .filter((r) => !query.teamId || r.team_id === query.teamId)
      .filter((r) => !query.type || r.type === query.type)
      .map(toEventDto);
  }

  async update(id: string, input: EventInput): Promise<EventDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    await this.db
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
      )
      .run();
    return this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
    return true;
  }
}
