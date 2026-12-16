import type {
  ExpenseLineDto,
  ExpenseReportInput,
  ExpenseReportDetailDto,
  ExpenseReportDto,
  ExpenseTicketDto,
  ExpenseTicketFormat,
  ExpenseType,
} from '@pumas/shared-contracts';
import { EXPENSE_TICKETS_MAX, expenseTotal } from '@pumas/shared-contracts';

/**
 * Reports a caller may reach: `'all'` (bureau) or the coached teams, plus the
 * Club reports (no team) the caller filed.
 */
export type ExpenseReportScope =
  'all' | { readonly teamIds: ReadonlySet<string>; readonly userId: string };

interface ReportRow {
  id: string;
  team_id: string | null;
  team_name: string | null;
  place: string | null;
  purpose: string | null;
  created_by: string | null;
  trip_date: string;
  event_id: string | null;
  event_starts_at: string | null;
  event_location: string | null;
  payee_user_id: string | null;
  payee_name: string;
  created_by_name: string;
  created_at: string;
  total_cents: number;
  paid_on: string | null;
  paid_by_name: string | null;
  exported_on: string | null;
  ticket_count: number;
}

interface LineRow {
  type: ExpenseType;
  other_label: string | null;
  amount_cents: number;
  comment: string | null;
}

interface TicketRow {
  id: string;
  file_name: string;
  format: ExpenseTicketFormat;
  size_bytes: number;
}

const SELECT_REPORTS = `
  SELECT r.id, r.team_id, t.name AS team_name, r.place, r.purpose, r.created_by,
         r.trip_date, r.event_id,
         e.starts_at AS event_starts_at, e.location AS event_location,
         r.payee_user_id, r.payee_name, r.created_by_name, r.created_at,
         r.total_cents, r.paid_on, r.paid_by_name, r.exported_on,
         (SELECT COUNT(*) FROM expense_report_tickets k
           WHERE k.report_id = r.id) AS ticket_count
  FROM expense_reports r
  LEFT JOIN teams t ON t.id = r.team_id
  LEFT JOIN events e ON e.id = r.event_id`;

function toDto(row: ReportRow): ExpenseReportDto {
  return {
    id: row.id,
    teamId: row.team_id,
    teamName: row.team_name,
    place: row.place,
    purpose: row.purpose,
    createdById: row.created_by,
    tripDate: row.trip_date,
    match:
      row.event_id !== null && row.event_starts_at !== null
        ? {
            id: row.event_id,
            startsAt: row.event_starts_at,
            location: row.event_location,
          }
        : null,
    payeeUserId: row.payee_user_id,
    payeeName: row.payee_name,
    createdByName: row.created_by_name,
    createdAt: row.created_at,
    totalCents: row.total_cents,
    state: row.paid_on === null ? 'unpaid' : 'paid',
    paidOn: row.paid_on,
    paidByName: row.paid_by_name,
    exportedOn: row.exported_on,
    ticketCount: row.ticket_count,
  };
}

/** Expense reports (DF-023, DT-068): D1 access, no authorization decision. */
export class ExpenseReportRepository {
  constructor(private readonly db: D1Database) {}

  /** Reports in `scope`, latest trip first. */
  async list(scope: ExpenseReportScope): Promise<ExpenseReportDto[]> {
    const order = 'ORDER BY r.trip_date DESC, r.created_at DESC, r.id';
    const statement =
      scope === 'all'
        ? this.db.prepare(`${SELECT_REPORTS} ${order}`)
        : // Keep in step with `reportInScope` (expense-access.ts).
          this.db
            .prepare(
              `${SELECT_REPORTS}
               WHERE r.team_id IN (SELECT value FROM json_each(?))
                  OR (r.team_id IS NULL AND r.created_by = ?) ${order}`,
            )
            .bind(JSON.stringify([...scope.teamIds]), scope.userId);
    const { results } = await statement.all<ReportRow>();
    return results.map(toDto);
  }

  /** One report with its lines and tickets, or `null`. */
  async findById(id: string): Promise<ExpenseReportDetailDto | null> {
    const row = await this.db
      .prepare(`${SELECT_REPORTS} WHERE r.id = ?`)
      .bind(id)
      .first<ReportRow>();
    if (!row) return null;
    const [lines, tickets] = await Promise.all([
      this.db
        .prepare(
          `SELECT type, other_label, amount_cents, comment
           FROM expense_report_lines WHERE report_id = ? ORDER BY position`,
        )
        .bind(id)
        .all<LineRow>(),
      this.db
        .prepare(
          `SELECT id, file_name, format, size_bytes FROM expense_report_tickets
           WHERE report_id = ? ORDER BY created_at, rowid`,
        )
        .bind(id)
        .all<TicketRow>(),
    ]);
    return {
      ...toDto(row),
      lines: lines.results.map((l): ExpenseLineDto => ({
        type: l.type,
        otherLabel: l.other_label,
        amountCents: l.amount_cents,
        comment: l.comment,
      })),
      tickets: tickets.results.map((k): ExpenseTicketDto => ({
        id: k.id,
        fileName: k.file_name,
        format: k.format,
        sizeBytes: k.size_bytes,
      })),
    };
  }

  /** Bytes held by every ticket. */
  async ticketBytesUsed(): Promise<number> {
    const row = await this.db
      .prepare(
        'SELECT COALESCE(SUM(size_bytes), 0) AS used FROM expense_report_tickets',
      )
      .first<{ used: number }>();
    return row?.used ?? 0;
  }

  /** Inserts a report and its lines in one batch; returns the stored report. */
  async create(
    input: ExpenseReportInput,
    names: { payeeName: string; createdBy: string; createdByName: string },
  ): Promise<ExpenseReportDetailDto> {
    const id = crypto.randomUUID();
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO expense_reports (id, team_id, event_id, place, purpose, trip_date,
                                        payee_user_id, payee_name, created_by, created_by_name, total_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          input.teamId,
          input.eventId,
          input.place,
          input.purpose,
          input.tripDate,
          input.payeeUserId,
          names.payeeName,
          names.createdBy,
          names.createdByName,
          expenseTotal(input.lines),
        ),
      this.insertLines(id, input.lines),
    ]);
    return this.requireReport(id);
  }

  /**
   * Rewrites an unpaid report and replaces its lines in one batch; `null`
   * (nothing written) when the report is paid, e.g. paid since it was read.
   */
  async update(
    id: string,
    input: ExpenseReportInput,
    payeeName: string,
  ): Promise<ExpenseReportDetailDto | null> {
    const [updated] = await this.db.batch([
      this.db
        .prepare(
          `UPDATE expense_reports
           SET team_id = ?, event_id = ?, place = ?, purpose = ?, trip_date = ?, payee_user_id = ?,
               payee_name = ?, total_cents = ?,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ? AND paid_on IS NULL`,
        )
        .bind(
          input.teamId,
          input.eventId,
          input.place,
          input.purpose,
          input.tripDate,
          input.payeeUserId,
          payeeName,
          expenseTotal(input.lines),
          id,
        ),
      this.db
        .prepare(
          `DELETE FROM expense_report_lines
           WHERE report_id = ?
             AND EXISTS (SELECT 1 FROM expense_reports WHERE id = ? AND paid_on IS NULL)`,
        )
        .bind(id, id),
      this.insertLines(id, input.lines),
    ]);
    return updated.meta.changes > 0 ? this.requireReport(id) : null;
  }

  /**
   * Deletes the report; its lines and ticket rows go with it (cascade).
   * `unpaidOnly` leaves a paid report alone. Returns the tickets deleted with
   * it, read in the same transaction (their R2 objects are the caller's), or
   * `null` when no report went.
   */
  async delete(
    id: string,
    options?: { unpaidOnly?: boolean },
  ): Promise<readonly Pick<ExpenseTicketDto, 'id' | 'format'>[] | null> {
    const guard = options?.unpaidOnly ? ' AND paid_on IS NULL' : '';
    const [tickets, deleted] = await this.db.batch([
      this.db
        .prepare(
          'SELECT id, format FROM expense_report_tickets WHERE report_id = ?',
        )
        .bind(id),
      this.db
        .prepare(`DELETE FROM expense_reports WHERE id = ?${guard}`)
        .bind(id),
    ]);
    return deleted.meta.changes > 0
      ? (tickets.results as Pick<ExpenseTicketDto, 'id' | 'format'>[])
      : null;
  }

  /**
   * Marks the report unpaid (`null`) or paid (date, author id and copied
   * name). Paying only touches an unpaid report, so of two concurrent calls
   * one wins; returns whether a row changed.
   */
  async setPaid(
    id: string,
    paid: { on: string; by: string; byName: string } | null,
  ): Promise<boolean> {
    const guard = paid ? ' AND paid_on IS NULL' : '';
    const result = await this.db
      .prepare(
        `UPDATE expense_reports SET paid_on = ?, paid_by = ?, paid_by_name = ? WHERE id = ?${guard}`,
      )
      .bind(paid?.on ?? null, paid?.by ?? null, paid?.byName ?? null, id)
      .run();
    return result.meta.changes > 0;
  }

  /**
   * Stores a ticket row (its object is already in R2) when the report is
   * unpaid and below the ticket limit at write time; returns whether it was
   * stored.
   */
  async addTicket(reportId: string, t: ExpenseTicketDto): Promise<boolean> {
    const result = await this.db
      .prepare(
        `INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes)
         SELECT ?, ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM expense_reports WHERE id = ? AND paid_on IS NULL)
           AND (SELECT COUNT(*) FROM expense_report_tickets WHERE report_id = ?) < ?`,
      )
      .bind(
        t.id,
        reportId,
        t.fileName,
        t.format,
        t.sizeBytes,
        reportId,
        reportId,
        EXPENSE_TICKETS_MAX,
      )
      .run();
    return result.meta.changes > 0;
  }

  /**
   * Deletes a ticket row of an unpaid report; returns whether it went (not
   * when the report was paid or the ticket removed since it was read).
   */
  async removeTicket(reportId: string, ticketId: string): Promise<boolean> {
    const result = await this.db
      .prepare(
        `DELETE FROM expense_report_tickets
         WHERE id = ? AND report_id = ?
           AND EXISTS (SELECT 1 FROM expense_reports WHERE id = ? AND paid_on IS NULL)`,
      )
      .bind(ticketId, reportId, reportId)
      .run();
    return result.meta.changes > 0;
  }

  /** Records the day of the last export. */
  async markExported(id: string, on: string): Promise<void> {
    await this.db
      .prepare('UPDATE expense_reports SET exported_on = ? WHERE id = ?')
      .bind(on, id)
      .run();
  }

  /** Account that filed the report; `null` once that account is deleted. */
  async createdBy(id: string): Promise<string | null> {
    const row = await this.db
      .prepare('SELECT created_by FROM expense_reports WHERE id = ?')
      .bind(id)
      .first<{ created_by: string | null }>();
    return row?.created_by ?? null;
  }

  /**
   * One statement for any number of lines (`json_each`, keyed by position);
   * inserts nothing when the report is paid (a concurrent payment).
   */
  private insertLines(reportId: string, lines: readonly ExpenseLineDto[]) {
    return this.db
      .prepare(
        `INSERT INTO expense_report_lines (report_id, position, type, other_label, amount_cents, comment)
         SELECT ?, CAST(key AS INTEGER), json_extract(value, '$.type'),
                json_extract(value, '$.otherLabel'),
                json_extract(value, '$.amountCents'),
                json_extract(value, '$.comment')
         FROM json_each(?)
         WHERE EXISTS (SELECT 1 FROM expense_reports WHERE id = ? AND paid_on IS NULL)`,
      )
      .bind(reportId, JSON.stringify(lines), reportId);
  }

  private async requireReport(id: string): Promise<ExpenseReportDetailDto> {
    const report = await this.findById(id);
    if (!report) throw new Error(`Expense report ${id} vanished after write`);
    return report;
  }
}
