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
 * Accès à la table `teams` de D1 (US002-BACK). Une équipe est rattachée à une
 * catégorie (`category_id`). Cloisonnement RGPD appliqué en amont (DT-006).
 * Porte aussi le **défaut d'officiels** dans le satellite 1:1
 * `team_official_defaults` (migration 0006) : `null` = pas de défaut.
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

/** Projette une ligne D1 (équipe + défaut d'officiels optionnel) vers le DTO partagé. */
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

  /** Crée une équipe rattachée à `categoryId`, avec un défaut d'officiels optionnel. */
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

  /** Liste toutes les équipes, triées par nom, avec leur défaut d'officiels. */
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

  /** Retrouve une équipe par id (avec son défaut d'officiels), ou `null`. */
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
   * Met à jour une équipe (catégorie, nom et/ou défaut d'officiels). Renvoie
   * l'enregistrement à jour, ou `null` si l'id n'existe pas. `officialDefaults`
   * absent = inchangé, `null` = supprime le défaut, objet = remplace.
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

  /** Supprime une équipe. Renvoie `true` si une ligne a été supprimée. */
  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM teams WHERE id = ?').bind(id).run();
    return true;
  }

  /** Nombre de joueurs rattachés (garde-fou de suppression). */
  async countPlayers(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM players WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Nombre de comptes rattachés à cette équipe (garde-fou de suppression). */
  async countUsers(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM user_teams WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Nombre de comptes qui jouent dans cette équipe (garde-fou de suppression). */
  async countPlayedBy(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM user_played_teams WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Nombre d'événements rattachés (garde-fou de suppression, spec événements). */
  async countEvents(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM events WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }
}
