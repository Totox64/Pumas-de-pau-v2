import type { CategoryDto } from '@pumas/shared-contracts';

/**
 * Access to the D1 `categories` table (US002-BACK). Holds all the SQL of the
 * reference data categories. GDPR partitioning (DT-006) is applied upstream by
 * the authorization middleware (`requireRole('bureau-admin')`).
 */

interface CategoryRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

/** Maps a D1 row to the shared DTO (`shared-contracts` contract). */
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

  /** Creates a category and returns its record. */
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

  /** Lists every category, sorted by name. */
  async list(): Promise<CategoryDto[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM categories ORDER BY name')
      .all<CategoryRow>();
    return results.map(toCategoryDto);
  }

  /** Finds a category by id, or `null`. */
  async findById(id: string): Promise<CategoryDto | null> {
    const row = await this.db
      .prepare('SELECT * FROM categories WHERE id = ?')
      .bind(id)
      .first<CategoryRow>();
    return row ? toCategoryDto(row) : null;
  }

  /** Renames a category. Returns the record, or `null`. */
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

  /** Deletes a category. Returns `true` when a row was deleted. */
  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
    return true;
  }

  /** Number of teams attached to it (deletion guard). */
  async countTeams(id: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM teams WHERE category_id = ?')
      .bind(id)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }
}
