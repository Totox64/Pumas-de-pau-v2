import { DIPLOMA_CODES } from '@pumas/shared-contracts';
import type { OfficialPost, ValidityYears } from '@pumas/shared-contracts';

interface DiplomaRow {
  code: string;
  validity_years: number | null;
}

/**
 * Access to the `diplomas` table (migration 0010): validity duration per
 * diploma. Every contract code is answered; a code missing from the table
 * never expires (`null`).
 */
export class DiplomaRepository {
  constructor(private readonly db: D1Database) {}

  async validityYears(): Promise<ValidityYears> {
    const { results } = await this.db
      .prepare('SELECT code, validity_years FROM diplomas ORDER BY code')
      .all<DiplomaRow>();
    const byCode = new Map(results.map((r) => [r.code, r.validity_years]));
    return Object.fromEntries(
      DIPLOMA_CODES.map((code) => [code, byCode.get(code) ?? null]),
    ) as ValidityYears;
  }

  /** Full replacement (one `batch`, one `UPDATE` per contract code), then re-read. */
  async replaceValidityYears(years: ValidityYears): Promise<ValidityYears> {
    await this.db.batch(
      DIPLOMA_CODES.map((code) =>
        this.db
          .prepare('UPDATE diplomas SET validity_years = ? WHERE code = ?')
          .bind(years[code], code),
      ),
    );
    return this.validityYears();
  }

  /**
   * Posts each user was retained on, on a locked match played in `year`
   * (`starts_at` in `[year-01-01, year+1-01-01)`). An unlocked match does not
   * count: its retained flags are cleared when it is unlocked.
   */
  async retainedPostsByUser(
    year: number,
  ): Promise<ReadonlyMap<string, ReadonlySet<OfficialPost>>> {
    const { results } = await this.db
      .prepare(
        `SELECT DISTINCT r.user_id, r.post
         FROM event_official_responses r
         JOIN match_officials m ON m.event_id = r.event_id
         JOIN events e ON e.id = r.event_id
         WHERE r.retained = 1 AND r.post IS NOT NULL
           AND m.locked_at IS NOT NULL
           AND e.starts_at >= ? AND e.starts_at < ?`,
      )
      .bind(`${year}-01-01`, `${year + 1}-01-01`)
      .all<{ user_id: string; post: OfficialPost }>();
    const byUser = new Map<string, Set<OfficialPost>>();
    for (const { user_id, post } of results) {
      const posts = byUser.get(user_id) ?? new Set<OfficialPost>();
      posts.add(post);
      byUser.set(user_id, posts);
    }
    return byUser;
  }
}
