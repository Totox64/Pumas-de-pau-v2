/** Every statement of the Kanban. */
import type {
  KanbanCommentDto,
  KanbanFileDto,
  KanbanFileFormat,
  KanbanMemberDto,
  KanbanStatus,
  KanbanTicketCreation,
  KanbanTicketDetailDto,
  KanbanTicketDto,
  KanbanTicketEdit,
} from '@pumas/shared-contracts';

const byName = new Intl.Collator('fr');

/** A comment as its author may write it: under its ticket, by that account. */
export interface OwnComment {
  readonly ticketId: string;
  readonly commentId: string;
  readonly authorId: string;
}

/** Accounts holding the role today: the only assignable and listed people. */
const BOARD_ROLE = 'bureau-admin';

const MEMBER_JOIN = `JOIN user_roles r ON r.user_id = u.id AND r.role = '${BOARD_ROLE}'`;

/** The card columns of `kanban_tickets t`, plus `extra` columns. */
const ticketSelect = (extra = '') => `
  SELECT t.id, t.title, t.status, t.created_at, t.moved_at,
         (SELECT COUNT(*) FROM kanban_comments c WHERE c.ticket_id = t.id) AS comment_count,
         (SELECT COUNT(*) FROM kanban_files f WHERE f.ticket_id = t.id) AS file_count
         ${extra}
  FROM kanban_tickets t`;

interface TicketRow {
  id: string;
  title: string;
  status: KanbanStatus;
  created_at: string;
  moved_at: string;
  comment_count: number;
  file_count: number;
}

interface MemberRow {
  id: string;
  first_name: string;
  last_name: string;
}

function toMembers(rows: readonly MemberRow[]): KanbanMemberDto[] {
  return rows
    .map((r) => ({
      userId: r.id,
      firstName: r.first_name,
      lastName: r.last_name,
    }))
    .sort(
      (a, b) =>
        byName.compare(a.lastName, b.lastName) ||
        byName.compare(a.firstName, b.firstName) ||
        a.userId.localeCompare(b.userId),
    );
}

function toTicket(
  row: TicketRow,
  assignees: readonly MemberRow[],
): KanbanTicketDto {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    assignees: toMembers(assignees),
    commentCount: row.comment_count,
    fileCount: row.file_count,
    createdAt: row.created_at,
    movedAt: row.moved_at,
  };
}

export class KanbanRepository {
  constructor(private readonly db: D1Database) {}

  async listMembers(): Promise<KanbanMemberDto[]> {
    const { results } = await this.db
      .prepare(
        `SELECT u.id, u.first_name, u.last_name FROM users u ${MEMBER_JOIN}`,
      )
      .all<MemberRow>();
    return toMembers(results);
  }

  async isMember(userId: string): Promise<boolean> {
    const row = await this.db
      .prepare('SELECT 1 AS ok FROM user_roles WHERE user_id = ? AND role = ?')
      .bind(userId, BOARD_ROLE)
      .first();
    return row !== null;
  }

  /** `true` when each of these distinct ids is a member: one single query. */
  async areMembers(userIds: readonly string[]): Promise<boolean> {
    const row = await this.db
      .prepare(
        `SELECT COUNT(*) AS found FROM user_roles
         WHERE role = ? AND user_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(BOARD_ROLE, JSON.stringify(userIds))
      .first<{ found: number }>();
    return row?.found === userIds.length;
  }

  /** Every card, the last created or moved first. */
  async listTickets(): Promise<KanbanTicketDto[]> {
    const [tickets, assignees] = await Promise.all([
      this.db
        .prepare(`${ticketSelect()} ORDER BY t.moved_at DESC, t.id`)
        .all<TicketRow>(),
      this.db
        .prepare(
          `SELECT a.ticket_id, u.id, u.first_name, u.last_name
           FROM kanban_ticket_assignees a
           JOIN users u ON u.id = a.user_id ${MEMBER_JOIN}`,
        )
        .all<MemberRow & { ticket_id: string }>(),
    ]);
    const byTicket = new Map<string, MemberRow[]>();
    for (const row of assignees.results) {
      const list = byTicket.get(row.ticket_id);
      if (list) list.push(row);
      else byTicket.set(row.ticket_id, [row]);
    }
    return tickets.results.map((t) => toTicket(t, byTicket.get(t.id) ?? []));
  }

  async findTicket(id: string): Promise<KanbanTicketDetailDto | null> {
    const select = ticketSelect(`, t.description,
         (SELECT u.first_name || ' ' || u.last_name FROM users u
          WHERE u.id = t.created_by) AS created_by_name`);
    const row = await this.db
      .prepare(`${select} WHERE t.id = ?`)
      .bind(id)
      .first<
        TicketRow & { description: string; created_by_name: string | null }
      >();
    if (!row) return null;
    const [assignees, comments, files] = await Promise.all([
      this.db
        .prepare(
          `SELECT u.id, u.first_name, u.last_name
           FROM kanban_ticket_assignees a
           JOIN users u ON u.id = a.user_id ${MEMBER_JOIN}
           WHERE a.ticket_id = ?`,
        )
        .bind(id)
        .all<MemberRow>(),
      this.listComments(id),
      this.listFiles(id),
    ]);
    return {
      ...toTicket(row, assignees.results),
      description: row.description,
      createdByName: row.created_by_name,
      comments,
      files,
    };
  }

  private async listComments(ticketId: string): Promise<KanbanCommentDto[]> {
    const { results } = await this.db
      .prepare(
        `SELECT c.id, c.author_id, u.first_name || ' ' || u.last_name AS author_name,
                c.body, c.created_at
         FROM kanban_comments c
         LEFT JOIN users u ON u.id = c.author_id
         WHERE c.ticket_id = ?
         ORDER BY c.created_at, c.id`,
      )
      .bind(ticketId)
      .all<{
        id: string;
        author_id: string | null;
        author_name: string | null;
        body: string;
        created_at: string;
      }>();
    return results.map((r) => ({
      id: r.id,
      authorId: r.author_id,
      authorName: r.author_name,
      body: r.body,
      createdAt: r.created_at,
    }));
  }

  private async listFiles(ticketId: string): Promise<KanbanFileDto[]> {
    const { results } = await this.db
      .prepare(
        `SELECT id, file_name, format, size_bytes FROM kanban_files
         WHERE ticket_id = ? ORDER BY created_at, id`,
      )
      .bind(ticketId)
      .all<{
        id: string;
        file_name: string;
        format: KanbanFileFormat;
        size_bytes: number;
      }>();
    return results.map((r) => ({
      id: r.id,
      fileName: r.file_name,
      format: r.format,
      sizeBytes: r.size_bytes,
    }));
  }

  /** `null` when the ticket has no such file. */
  async findFile(
    ticketId: string,
    fileId: string,
  ): Promise<KanbanFileDto | null> {
    const files = await this.listFiles(ticketId);
    return files.find((f) => f.id === fileId) ?? null;
  }

  /**
   * Inserts nothing, and returns `false`, when the ticket is gone or `done`,
   * or when the file would pass `limitBytes`: checked in the statement itself,
   * so two concurrent uploads cannot pass the limit together.
   */
  async addFile(
    ticketId: string,
    file: KanbanFileDto,
    limitBytes: number,
    now: string = new Date().toISOString(),
  ): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        `INSERT INTO kanban_files (id, ticket_id, file_name, format, size_bytes, created_at)
         SELECT ?, id, ?, ?, ?, ? FROM kanban_tickets
         WHERE id = ? AND status <> 'done'
           AND (SELECT COALESCE(SUM(size_bytes), 0) FROM kanban_files) + ? <= ?`,
      )
      .bind(
        file.id,
        file.fileName,
        file.format,
        file.sizeBytes,
        now,
        ticketId,
        file.sizeBytes,
        limitBytes,
      )
      .run();
    return meta.changes > 0;
  }

  async removeFile(ticketId: string, fileId: string): Promise<void> {
    await this.db
      .prepare('DELETE FROM kanban_files WHERE id = ? AND ticket_id = ?')
      .bind(fileId, ticketId)
      .run();
  }

  /**
   * Files of the tickets `done` since a month or more at `now`, oldest first.
   * The month is added to `moved_at` (a month taken off `now` would delete
   * too early after a short month).
   */
  async listExpiredFiles(
    now: string,
    limit: number,
  ): Promise<{ id: string; format: KanbanFileFormat }[]> {
    const { results } = await this.db
      .prepare(
        `SELECT f.id, f.format FROM kanban_files f
         JOIN kanban_tickets t ON t.id = f.ticket_id
         WHERE t.status = 'done'
           AND strftime('%Y-%m-%dT%H:%M:%fZ', t.moved_at, '+1 month') <= ?
         ORDER BY t.moved_at, f.id LIMIT ?`,
      )
      .bind(now, limit)
      .all<{ id: string; format: KanbanFileFormat }>();
    return results;
  }

  /** The ids travel as one JSON parameter: no bound parameter limit. */
  async removeFiles(ids: readonly string[]): Promise<void> {
    await this.db
      .prepare(
        'DELETE FROM kanban_files WHERE id IN (SELECT value FROM json_each(?))',
      )
      .bind(JSON.stringify(ids))
      .run();
  }

  /** Total size of the Kanban files, the figure the storage limit applies to. */
  async fileBytesUsed(): Promise<number> {
    const row = await this.db
      .prepare('SELECT COALESCE(SUM(size_bytes), 0) AS used FROM kanban_files')
      .first<{ used: number }>();
    return row?.used ?? 0;
  }

  async ticketExists(id: string): Promise<boolean> {
    const row = await this.db
      .prepare('SELECT 1 AS ok FROM kanban_tickets WHERE id = ?')
      .bind(id)
      .first();
    return row !== null;
  }

  /** `null` when the ticket does not exist. */
  async ticketStatus(id: string): Promise<KanbanStatus | null> {
    const row = await this.db
      .prepare('SELECT status FROM kanban_tickets WHERE id = ?')
      .bind(id)
      .first<{ status: KanbanStatus }>();
    return row?.status ?? null;
  }

  /** Stores a new `todo` ticket with its assignees and returns its id. */
  async createTicket(
    input: KanbanTicketCreation,
    createdBy: string,
    now: string = new Date().toISOString(),
  ): Promise<string> {
    const id = crypto.randomUUID();
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO kanban_tickets (id, title, description, status, created_by, created_at, moved_at)
           VALUES (?, ?, ?, 'todo', ?, ?, ?)`,
        )
        .bind(id, input.title, input.description, createdBy, now, now),
      ...input.assigneeIds.map((userId) => this.assignment(id, userId)),
    ]);
    return id;
  }

  /** `false` when the ticket does not exist. */
  async updateTicket(id: string, edit: KanbanTicketEdit): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        'UPDATE kanban_tickets SET title = ?, description = ? WHERE id = ?',
      )
      .bind(edit.title, edit.description, id)
      .run();
    return meta.changes > 0;
  }

  /**
   * `true` only on a real column change, which also restarts `moved_at`;
   * `false` when the ticket is already there or does not exist.
   */
  async setStatus(
    id: string,
    status: KanbanStatus,
    now: string = new Date().toISOString(),
  ): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        'UPDATE kanban_tickets SET status = ?, moved_at = ? WHERE id = ? AND status <> ?',
      )
      .bind(status, now, id, status)
      .run();
    return meta.changes > 0;
  }

  /** `false` when the ticket does not exist. */
  async addComment(
    ticketId: string,
    authorId: string,
    body: string,
    now: string = new Date().toISOString(),
  ): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        `INSERT INTO kanban_comments (id, ticket_id, author_id, body, created_at)
         SELECT ?, id, ?, ?, ? FROM kanban_tickets WHERE id = ?`,
      )
      .bind(crypto.randomUUID(), authorId, body, now, ticketId)
      .run();
    return meta.changes > 0;
  }

  /** `false` when there is no such comment of this author. */
  async updateComment(own: OwnComment, body: string): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        `UPDATE kanban_comments SET body = ?
         WHERE id = ? AND ticket_id = ? AND author_id = ?`,
      )
      .bind(body, own.commentId, own.ticketId, own.authorId)
      .run();
    return meta.changes > 0;
  }

  /** `false` when there is no such comment of this author. */
  async removeComment(own: OwnComment): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        `DELETE FROM kanban_comments
         WHERE id = ? AND ticket_id = ? AND author_id = ?`,
      )
      .bind(own.commentId, own.ticketId, own.authorId)
      .run();
    return meta.changes > 0;
  }

  async commentExists(ticketId: string, commentId: string): Promise<boolean> {
    const row = await this.db
      .prepare(
        'SELECT 1 AS ok FROM kanban_comments WHERE id = ? AND ticket_id = ?',
      )
      .bind(commentId, ticketId)
      .first();
    return row !== null;
  }

  /** The assignees who still hold `bureau-admin`. */
  async assigneeIds(ticketId: string): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        `SELECT a.user_id AS id FROM kanban_ticket_assignees a
         JOIN users u ON u.id = a.user_id ${MEMBER_JOIN}
         WHERE a.ticket_id = ?`,
      )
      .bind(ticketId)
      .all<{ id: string }>();
    return results.map((r) => r.id);
  }

  /** Inserts nothing when the ticket or the board member is gone. */
  private assignment(ticketId: string, userId: string): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT OR IGNORE INTO kanban_ticket_assignees (ticket_id, user_id)
         SELECT t.id, r.user_id FROM kanban_tickets t, user_roles r
         WHERE t.id = ? AND r.user_id = ? AND r.role = '${BOARD_ROLE}'`,
      )
      .bind(ticketId, userId);
  }

  async addAssignee(ticketId: string, userId: string): Promise<void> {
    await this.assignment(ticketId, userId).run();
  }

  async removeAssignee(ticketId: string, userId: string): Promise<void> {
    await this.db
      .prepare(
        'DELETE FROM kanban_ticket_assignees WHERE ticket_id = ? AND user_id = ?',
      )
      .bind(ticketId, userId)
      .run();
  }

  /**
   * Deletes the ticket and, by cascade, everything on it. Returns the files it
   * had, read in the same transaction, or `null` when there was no ticket.
   */
  async deleteTicket(
    id: string,
  ): Promise<{ id: string; format: KanbanFileFormat }[] | null> {
    const [files, deleted] = await this.db.batch<{
      id: string;
      format: KanbanFileFormat;
    }>([
      this.db
        .prepare('SELECT id, format FROM kanban_files WHERE ticket_id = ?')
        .bind(id),
      this.db.prepare('DELETE FROM kanban_tickets WHERE id = ?').bind(id),
    ]);
    return deleted && deleted.meta.changes > 0 ? (files?.results ?? []) : null;
  }
}
