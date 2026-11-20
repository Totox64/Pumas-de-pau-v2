export interface ParentLink {
  readonly childId: string;
  readonly parentId: string;
}

/**
 * Access to the `user_parents` table (D1): `user_id` is the child. Pure
 * storage: which links are effective is decided by `isEffectiveLink` (reads)
 * and by the SQL mirror in {@link FamilyRepository.link} (limits).
 */
export class FamilyRepository {
  constructor(private readonly db: D1Database) {}

  /** Parents of a child, oldest link first. */
  async parentIdsOf(childId: string): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        'SELECT parent_id FROM user_parents WHERE user_id = ? ORDER BY created_at, rowid',
      )
      .bind(childId)
      .all<{ parent_id: string }>();
    return results.map((r) => r.parent_id);
  }

  /** Children of a parent, most recent link first. */
  async childIdsOf(parentId: string): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        'SELECT user_id FROM user_parents WHERE parent_id = ? ORDER BY created_at DESC, rowid DESC',
      )
      .bind(parentId)
      .all<{ user_id: string }>();
    return results.map((r) => r.user_id);
  }

  /** Every link, oldest first. */
  async allLinks(): Promise<ParentLink[]> {
    const { results } = await this.db
      .prepare(
        'SELECT user_id, parent_id FROM user_parents ORDER BY created_at, rowid',
      )
      .all<{ user_id: string; parent_id: string }>();
    return results.map((r) => ({ childId: r.user_id, parentId: r.parent_id }));
  }

  async isLinked(childId: string, parentId: string): Promise<boolean> {
    const row = await this.db
      .prepare(
        'SELECT 1 AS found FROM user_parents WHERE user_id = ? AND parent_id = ?',
      )
      .bind(childId, parentId)
      .first<{ found: number }>();
    return row !== null;
  }

  /**
   * Links a parent to a child in one statement, so the limits hold under
   * concurrency: at most 2 parents per child, at most 10 effective children
   * per parent (minor at `cutoff`, or without access). `false`: a limit is
   * reached and nothing was inserted. `cutoff` is `adultBirthDateCutoff(now)`.
   */
  async link(
    childId: string,
    parentId: string,
    cutoff: string,
  ): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO user_parents (user_id, parent_id)
         SELECT ?, ?
         WHERE (SELECT COUNT(*) FROM user_parents WHERE user_id = ?) < 2
           AND (SELECT COUNT(*) FROM user_parents p JOIN users c ON c.id = p.user_id
                WHERE p.parent_id = ? AND (c.birth_date > ? OR c.email IS NULL)) < 10`,
      )
      .bind(childId, parentId, childId, parentId, cutoff)
      .run();
    return result.meta.changes > 0;
  }

  /** `false` when the link did not exist. */
  async unlink(childId: string, parentId: string): Promise<boolean> {
    const result = await this.db
      .prepare('DELETE FROM user_parents WHERE user_id = ? AND parent_id = ?')
      .bind(childId, parentId)
      .run();
    return result.meta.changes > 0;
  }

  /**
   * Deletes the links of every child that is an adult at `cutoff` and has
   * access (`birth_date <= cutoff`, see `adultBirthDateCutoff`): they no longer
   * count. Returns the number of deleted rows.
   */
  async purgeIneffectiveLinks(cutoff: string): Promise<number> {
    const result = await this.db
      .prepare(
        'DELETE FROM user_parents WHERE user_id IN (SELECT id FROM users WHERE birth_date <= ? AND email IS NOT NULL)',
      )
      .bind(cutoff)
      .run();
    return result.meta.changes;
  }
}
