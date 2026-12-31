/**
 * Kanban contract of the board members (`bureau-admin`): statuses, DTOs,
 * limits, error codes and the pure input rules shared by the API and the club
 * app. A `KanbanTicket` is unrelated to the expense report tickets.
 */
import { hasControlCharacter } from './public-documents';

/** Columns of the board, in display order. */
export const KANBAN_STATUSES = ['todo', 'doing', 'done', 'blocked'] as const;
export type KanbanStatus = (typeof KANBAN_STATUSES)[number];

export const KANBAN_STATUS_LABELS: Readonly<Record<KanbanStatus, string>> = {
  todo: 'À faire',
  doing: 'En cours',
  done: 'Terminé',
  blocked: 'Bloqué',
};

export const KANBAN_TEXT_MAX = {
  title: 200,
  description: 5000,
  comment: 2000,
  fileName: 100,
} as const;

export const KANBAN_FILE_MAX_BYTES = 50_000_000;
export const KANBAN_FILE_FORMATS = [
  'jpg',
  'png',
  'pdf',
  'docx',
  'odt',
  'xlsx',
  'ods',
  'csv',
  'zip',
] as const;
export type KanbanFileFormat = (typeof KANBAN_FILE_FORMATS)[number];

export const KANBAN_URL = '/bureau-admin/kanban';

/** Page address that opens one ticket (target of the notifications). */
export function kanbanTicketUrl(id: string): string {
  return `${KANBAN_URL}?ticket=${id}`;
}

export const KANBAN_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  KANBAN_TICKET_NOT_FOUND: 'KANBAN_TICKET_NOT_FOUND',
  KANBAN_TICKET_DONE: 'KANBAN_TICKET_DONE',
  KANBAN_ASSIGNEE_REJECTED: 'KANBAN_ASSIGNEE_REJECTED',
  KANBAN_COMMENT_NOT_FOUND: 'KANBAN_COMMENT_NOT_FOUND',
  KANBAN_COMMENT_FORBIDDEN: 'KANBAN_COMMENT_FORBIDDEN',
  KANBAN_FILE_NOT_FOUND: 'KANBAN_FILE_NOT_FOUND',
  KANBAN_FILE_TOO_LARGE: 'KANBAN_FILE_TOO_LARGE',
  KANBAN_FILE_TYPE_REJECTED: 'KANBAN_FILE_TYPE_REJECTED',
  KANBAN_FILE_CONTENT_REJECTED: 'KANBAN_FILE_CONTENT_REJECTED',
  STORAGE_FULL: 'STORAGE_FULL',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
} as const;
export type KanbanErrorCode = keyof typeof KANBAN_ERROR_CODES;

/** A `bureau-admin` account: assignable, and listed by the person filter. */
export interface KanbanMemberDto {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
}

/** A card of the board. */
export interface KanbanTicketDto {
  readonly id: string;
  readonly title: string;
  readonly status: KanbanStatus;
  /** Only the assignees who still hold `bureau-admin`. */
  readonly assignees: readonly KanbanMemberDto[];
  readonly commentCount: number;
  readonly fileCount: number;
  readonly createdAt: string;
  /** Creation or last column change; orders a column, newest first. */
  readonly movedAt: string;
}

export interface KanbanCommentDto {
  readonly id: string;
  /** `null`, like the name, once the author's account has been deleted. */
  readonly authorId: string | null;
  readonly authorName: string | null;
  readonly body: string;
  readonly createdAt: string;
}

export interface KanbanFileDto {
  readonly id: string;
  readonly fileName: string;
  readonly format: KanbanFileFormat;
  readonly sizeBytes: number;
}

export interface KanbanTicketDetailDto extends KanbanTicketDto {
  readonly description: string;
  /** `null` once the creator's account has been deleted. */
  readonly createdByName: string | null;
  /** Oldest first. */
  readonly comments: readonly KanbanCommentDto[];
  readonly files: readonly KanbanFileDto[];
}

/** `GET /api/kanban`. `storage` counts the Kanban files only. */
export interface KanbanBoardResponse {
  readonly tickets: readonly KanbanTicketDto[];
  readonly members: readonly KanbanMemberDto[];
  readonly storage: {
    readonly usedBytes: number;
    readonly limitBytes: number;
  };
}

/** Every write on a ticket answers the whole ticket. */
export interface KanbanTicketResponse {
  readonly ticket: KanbanTicketDetailDto;
}

export interface KanbanTicketEdit {
  readonly title: string;
  readonly description: string;
}

export interface KanbanTicketCreation extends KanbanTicketEdit {
  readonly assigneeIds: readonly string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Trimmed one-line title of 1 to `max` characters, else `null`. */
function titleOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const text = v.trim();
  if (text === '' || text.length > KANBAN_TEXT_MAX.title) return null;
  return hasControlCharacter(text) ? null : text;
}

/** Trimmed text of at most `max` characters; line breaks and tabs admitted. */
function multilineOf(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const text = v.replace(/\r\n?/g, '\n').trim();
  if (text.length > max) return null;
  return hasControlCharacter(text.replace(/[\n\t]/g, '')) ? null : text;
}

export function parseKanbanTicketEdit(body: unknown): KanbanTicketEdit | null {
  if (!isRecord(body)) return null;
  const title = titleOf(body['title']);
  const description = multilineOf(
    body['description'],
    KANBAN_TEXT_MAX.description,
  );
  return title === null || description === null ? null : { title, description };
}

/** Description and assignees are optional at creation. */
export function parseKanbanTicketCreation(
  body: unknown,
): KanbanTicketCreation | null {
  if (!isRecord(body)) return null;
  const edit = parseKanbanTicketEdit({
    title: body['title'],
    description: body['description'] ?? '',
  });
  const ids = body['assigneeIds'] ?? [];
  if (edit === null || !Array.isArray(ids)) return null;
  if (!ids.every((id): id is string => typeof id === 'string' && id !== '')) {
    return null;
  }
  return { ...edit, assigneeIds: [...new Set(ids)] };
}

export function parseKanbanStatus(body: unknown): KanbanStatus | null {
  if (!isRecord(body)) return null;
  return KANBAN_STATUSES.find((s) => s === body['status']) ?? null;
}

/** The comment text, or `null` when empty or invalid. */
export function parseKanbanComment(body: unknown): string | null {
  if (!isRecord(body)) return null;
  return multilineOf(body['body'], KANBAN_TEXT_MAX.comment) || null;
}

/** Format deduced from the file extension, or `null` when not accepted. */
export function kanbanFileFormatOf(fileName: string): KanbanFileFormat | null {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return null;
  const extension = fileName.slice(dot + 1).toLowerCase();
  const format = extension === 'jpeg' ? 'jpg' : extension;
  return KANBAN_FILE_FORMATS.find((f) => f === format) ?? null;
}
