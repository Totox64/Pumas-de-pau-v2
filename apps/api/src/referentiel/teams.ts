import type {
  OfficialsRequirement,
  TeamDto,
  UpdateTeamInput,
} from '@pumas/shared-contracts';
import {
  requirementParams,
  toRequirement,
  type RequirementColumns,
} from '../officials/requirement-rows';

/**
 * Access to the D1 `teams` table (US002-BACK). A team belongs to a category
 * (`category_id`). GDPR partitioning is applied upstream (DT-006). Also holds
 * the **officials default** in the 1:1 satellite `team_official_defaults`
 * (migration 0006): `null` = no default.
 */

interface TeamRow {
  id: string;
  category_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface DefaultsRow extends RequirementColumns {
  team_id: string;
}

const UPSERT_DEFAULTS =
  'INSERT INTO team_official_defaults (team_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level) VALUES (?, ?, ?, ?, ?) ON CONFLICT(team_id) DO UPDATE SET arbitres_count = excluded.arbitres_count, arbitres_min_level = excluded.arbitres_min_level, scoreurs_count = excluded.scoreurs_count, scoreurs_min_level = excluded.scoreurs_min_level';

/** Maps a D1 row (team + optional officials default) to the shared DTO. */
export function toTeamDto(
  row: TeamRow,
  defaults: DefaultsRow | null = null,
): TeamDto {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    officialDefaults: defaults ? toRequirement(defaults) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class TeamRepository {
  constructor(private readonly db: D1Database) {}

  /** Creates a team in `categoryId`, with an optional officials default. */
  async create(
    categoryId: string,
    name: string,
    officialDefaults: OfficialsRequirement | null = null,
  ): Promise<TeamDto> {
    const id = crypto.randomUUID();
    await this.db.batch([
      this.db
        .prepare('INSERT INTO teams (id, category_id, name) VALUES (?, ?, ?)')
        .bind(id, categoryId, name),
      ...(officialDefaults
        ? [
            this.db
              .prepare(UPSERT_DEFAULTS)
              .bind(id, ...requirementParams(officialDefaults)),
          ]
        : []),
    ]);
    const created = await this.findById(id);
    if (!created) throw new Error('Team creation failed: row not found');
    return created;
  }

  /**
   * Name of each team of `ids` (id → name), in one query; duplicates allowed,
   * unknown ids left out, no query for an empty list.
   */
  async namesByIds(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const { results } = await this.db
      .prepare(
        'SELECT id, name FROM teams WHERE id IN (SELECT value FROM json_each(?))',
      )
      .bind(JSON.stringify([...new Set(ids)]))
      .all<{ id: string; name: string }>();
    return new Map(results.map((t) => [t.id, t.name]));
  }

  /** Every team, sorted by name, with its officials default. */
  async list(): Promise<TeamDto[]> {
    const [{ results }, { results: defaults }] = await Promise.all([
      this.db.prepare('SELECT * FROM teams ORDER BY name').all<TeamRow>(),
      this.db
        .prepare('SELECT * FROM team_official_defaults')
        .all<DefaultsRow>(),
    ]);
    return results.map((row) =>
      toTeamDto(row, defaults.find((d) => d.team_id === row.id) ?? null),
    );
  }

  /** A team by id (with its officials default), or `null`. */
  async findById(id: string): Promise<TeamDto | null> {
    const row = await this.db
      .prepare('SELECT * FROM teams WHERE id = ?')
      .bind(id)
      .first<TeamRow>();
    if (!row) return null;
    const defaults = await this.db
      .prepare('SELECT * FROM team_official_defaults WHERE team_id = ?')
      .bind(id)
      .first<DefaultsRow>();
    return toTeamDto(row, defaults);
  }

  /**
   * Updates a team (category, name and/or officials default). Returns the
   * updated record, or `null` when the id does not exist. `officialDefaults`
   * absent = unchanged, `null` = removes the default, object = replaces it.
   */
  async update(id: string, input: UpdateTeamInput): Promise<TeamDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const categoryId = input.categoryId ?? existing.categoryId;
    const name = input.name ?? existing.name;
    const statements = [
      this.db
        .prepare(
          `UPDATE teams SET category_id = ?, name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
        )
        .bind(categoryId, name, id),
    ];
    if (input.officialDefaults === null) {
      statements.push(
        this.db
          .prepare('DELETE FROM team_official_defaults WHERE team_id = ?')
          .bind(id),
      );
    } else if (input.officialDefaults !== undefined) {
      statements.push(
        this.db
          .prepare(UPSERT_DEFAULTS)
          .bind(id, ...requirementParams(input.officialDefaults)),
      );
    }
    await this.db.batch(statements);
    return this.findById(id);
  }

  /** Deletes a team. Returns `true` when a row was deleted. */
  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM teams WHERE id = ?').bind(id).run();
    return true;
  }

  /** Number of accounts attached to this team (deletion guard). */
  async countUsers(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM user_teams WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Number of accounts playing in this team (deletion guard). */
  async countPlayedBy(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM user_played_teams WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Number of attached events, « Autre » ones included (deletion guard). */
  async countEvents(id: string): Promise<number> {
    const row = await this.db
      .prepare(
        'SELECT COUNT(*) AS n FROM events WHERE team_id = ?1 OR id IN (SELECT event_id FROM event_teams WHERE team_id = ?1)',
      )
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Number of attached expense reports (deletion guard). */
  async countExpenseReports(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM expense_reports WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }
}
