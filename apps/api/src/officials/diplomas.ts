import { DIPLOMA_CODES } from '@pumas/shared-contracts';
import type { ValidityYears } from '@pumas/shared-contracts';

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
}
