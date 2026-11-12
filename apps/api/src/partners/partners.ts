import type {
  PartnerDto,
  PartnerGroupKey,
  PartnerMoveDirection,
} from '@pumas/shared-contracts';

/**
 * Access to the D1 `partners` table (DF-019, DT-058). Display order: group
 * `partners` then `special`, then `position`. Authorization is enforced by the
 * routes (`requireRole('bureau-admin')`).
 */

interface PartnerRow {
  id: string;
  name: string;
  url: string;
  group_key: PartnerGroupKey;
  position: number;
  logo_file_name: string;
  created_at: string;
  updated_at: string;
}

export interface PartnerInput {
  name: string;
  url: string;
  group: PartnerGroupKey;
}

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/** A group's next position, over `FROM partners WHERE group_key = ?`. */
const NEXT_POSITION = 'COALESCE(MAX(position), 0) + 1';

export function toPartnerDto(row: PartnerRow): PartnerDto {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    group: row.group_key,
    logoFileName: row.logo_file_name,
  };
}

export class PartnerRepository {
  constructor(private readonly db: D1Database) {}

  /** Group 'partners' then 'special', then position (the id breaks ties). */
  async list(): Promise<PartnerDto[]> {
    const { results } = await this.db
      .prepare(
        `SELECT * FROM partners ORDER BY CASE group_key WHEN 'partners' THEN 0 ELSE 1 END, position, id`,
      )
      .all<PartnerRow>();
    return results.map(toPartnerDto);
  }

  async findById(id: string): Promise<PartnerDto | null> {
    const row = await this.findRow(id);
    return row ? toPartnerDto(row) : null;
  }

  async count(): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS n FROM partners')
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /**
   * Appended at the end of its group: the position is computed inside the
   * INSERT, so two concurrent creations cannot read the same maximum. The
   * result is built from the input, not re-read: once the INSERT ran, nothing
   * can fail and orphan the row's logo.
   */
  async create(
    input: PartnerInput & { logoFileName: string },
  ): Promise<PartnerDto> {
    const id = crypto.randomUUID();
    await this.db
      .prepare(
        `INSERT INTO partners (id, name, url, group_key, position, logo_file_name) SELECT ?, ?, ?, ?, ${NEXT_POSITION}, ? FROM partners WHERE group_key = ?`,
      )
      .bind(
        id,
        input.name,
        input.url,
        input.group,
        input.logoFileName,
        input.group,
      )
      .run();
    return {
      id,
      name: input.name,
      url: input.url,
      group: input.group,
      logoFileName: input.logoFileName,
    };
  }

  /**
   * `null` when unknown. A group change appends at the end of the new group,
   * the position being computed inside the UPDATE (the SET expressions read
   * the row before the change). `replacedLogo`: the former file name when
   * `logoFileName` was given. Like `create`, the result is built from the
   * input once the UPDATE ran.
   */
  async update(
    id: string,
    input: PartnerInput & { logoFileName?: string },
  ): Promise<{ partner: PartnerDto; replacedLogo: string | null } | null> {
    const existing = await this.findRow(id);
    if (!existing) return null;
    const formerLogo = existing.logo_file_name;
    const logoFileName = input.logoFileName ?? formerLogo;
    await this.db
      .prepare(
        `UPDATE partners SET name = ?, url = ?, group_key = ?, position = CASE WHEN group_key = ? THEN position ELSE (SELECT ${NEXT_POSITION} FROM partners WHERE group_key = ?) END, logo_file_name = ?, updated_at = ${NOW} WHERE id = ?`,
      )
      .bind(
        input.name,
        input.url,
        input.group,
        input.group,
        input.group,
        logoFileName,
        id,
      )
      .run();
    return {
      partner: {
        id,
        name: input.name,
        url: input.url,
        group: input.group,
        logoFileName,
      },
      replacedLogo: input.logoFileName ? formerLogo : null,
    };
  }

  /**
   * Swaps with the neighbour of the same group by renumbering the whole group
   * 1..n in one batch, which also repairs duplicated positions; no-op at a
   * bound. Each UPDATE is scoped to the group read: a row moved to another
   * group meanwhile keeps its new position. `null` when unknown, including
   * when the row left its group (deleted or moved) between the two reads.
   */
  async move(
    id: string,
    direction: PartnerMoveDirection,
  ): Promise<PartnerDto[] | null> {
    const row = await this.findRow(id);
    if (!row) return null;
    const { results } = await this.db
      .prepare(
        'SELECT * FROM partners WHERE group_key = ? ORDER BY position, id',
      )
      .bind(row.group_key)
      .all<PartnerRow>();
    const index = results.findIndex((r) => r.id === id);
    if (index < 0) return null;
    const target = index + (direction === 'up' ? -1 : 1);
    if (target >= 0 && target < results.length) {
      const order = [...results];
      [order[index], order[target]] = [order[target], order[index]];
      const renumber = `UPDATE partners SET position = ?, updated_at = ${NOW} WHERE id = ? AND group_key = ?`;
      await this.db.batch(
        order
          .map((r, i) => ({ r, position: i + 1 }))
          .filter(({ r, position }) => r.position !== position)
          .map(({ r, position }) =>
            this.db.prepare(renumber).bind(position, r.id, row.group_key),
          ),
      );
    }
    return this.list();
  }

  /** The removed partner (for its logo), or `null`. */
  async delete(id: string): Promise<PartnerDto | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    await this.db.prepare('DELETE FROM partners WHERE id = ?').bind(id).run();
    return existing;
  }

  private findRow(id: string): Promise<PartnerRow | null> {
    return this.db
      .prepare('SELECT * FROM partners WHERE id = ?')
      .bind(id)
      .first<PartnerRow>();
  }
}
