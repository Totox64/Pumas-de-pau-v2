import type { CategoryDto } from '@pumas/shared-contracts';

/**
 * Accès à la table `categories` de D1 (US002-BACK). Encapsule tout le SQL relatif
 * aux catégories du référentiel. Le cloisonnement RGPD (DT-006) est appliqué en
 * amont par le middleware d'autorisation (`requireRole('bureau-admin')`).
 */

interface CategoryRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

/** Projette une ligne D1 vers le DTO partagé (contrat `shared-contracts`). */
export function toCategoryDto(row: CategoryRow): CategoryDto {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class CategoryRepository {
  constructor(private readonly db: D1Database) {}

  /** Crée une catégorie et retourne son enregistrement. */
  async create(name: string): Promise<CategoryDto> {
    const id = crypto.randomUUID();
    await this.db
      .prepare('INSERT INTO categories (id, name) VALUES (?, ?)')
      .bind(id, name)
      .run();
    const created = await this.findById(id);
    if (!created) throw new Error('Category creation failed: row not found');
    return created;
  }

  /** Liste toutes les catégories, triées par nom. */
  async list(): Promise<CategoryDto[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM categories ORDER BY name')
      .all<CategoryRow>();
    return results.map(toCategoryDto);
  }

  /** Retrouve une catégorie par id, ou `null`. */
  async findById(id: string): Promise<CategoryDto | null> {
    const row = await this.db
      .prepare('SELECT * FROM categories WHERE id = ?')
      .bind(id)
      .first<CategoryRow>();
    return row ? toCategoryDto(row) : null;
  }

  /** Met à jour le nom d'une catégorie. Renvoie l'enregistrement, ou `null`. */
  async update(id: string, name: string): Promise<CategoryDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    await this.db
      .prepare(
        `UPDATE categories SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
      )
      .bind(name, id)
      .run();
    return this.findById(id);
  }

  /** Supprime une catégorie. Renvoie `true` si une ligne a été supprimée. */
  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
    return true;
  }

  /** Nombre d'équipes rattachées (garde-fou de suppression). */
  async countTeams(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM teams WHERE category_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Nombre de comptes rattachés à cette catégorie (garde-fou de suppression). */
  async countUsers(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM users WHERE category_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }
}
