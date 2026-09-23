import type { TeamDto, UpdateTeamInput } from '@pumas/shared-contracts';

/**
 * Accès à la table `teams` de D1 (US002-BACK). Une équipe est rattachée à une
 * catégorie (`category_id`). Cloisonnement RGPD appliqué en amont (DT-006).
 */

interface TeamRow {
  id: string;
  category_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

/** Projette une ligne D1 vers le DTO partagé. */
export function toTeamDto(row: TeamRow): TeamDto {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class TeamRepository {
  constructor(private readonly db: D1Database) {}

  /** Crée une équipe rattachée à `categoryId`. */
  async create(categoryId: string, name: string): Promise<TeamDto> {
    const id = crypto.randomUUID();
    await this.db
      .prepare('INSERT INTO teams (id, category_id, name) VALUES (?, ?, ?)')
      .bind(id, categoryId, name)
      .run();
    const created = await this.findById(id);
    if (!created) throw new Error('Team creation failed: row not found');
    return created;
  }

  /** Liste toutes les équipes, triées par nom. */
  async list(): Promise<TeamDto[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM teams ORDER BY name')
      .all<TeamRow>();
    return results.map(toTeamDto);
  }

  /** Retrouve une équipe par id, ou `null`. */
  async findById(id: string): Promise<TeamDto | null> {
    const row = await this.db
      .prepare('SELECT * FROM teams WHERE id = ?')
      .bind(id)
      .first<TeamRow>();
    return row ? toTeamDto(row) : null;
  }

  /**
   * Met à jour une équipe (catégorie et/ou nom). Renvoie l'enregistrement à jour,
   * ou `null` si l'id n'existe pas.
   */
  async update(id: string, input: UpdateTeamInput): Promise<TeamDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const categoryId = input.categoryId ?? existing.categoryId;
    const name = input.name ?? existing.name;
    await this.db
      .prepare(
        `UPDATE teams SET category_id = ?, name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
      )
      .bind(categoryId, name, id)
      .run();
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

  /** Nombre d'événements rattachés (garde-fou de suppression, spec événements). */
  async countEvents(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM events WHERE team_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }
}
