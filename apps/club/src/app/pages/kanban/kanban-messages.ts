import {
  KANBAN_ERROR_CODES,
  KANBAN_FILE_FORMATS,
  KANBAN_FILE_MAX_BYTES,
  KANBAN_STATUS_LABELS,
  formatStorage,
  kanbanFileFormatOf,
  type KanbanStatus,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';

/** User-facing messages of the Kanban. */
export const KANBAN_LOAD_FAILED_MESSAGE =
  'Le Kanban est indisponible pour le moment.';
export const KANBAN_TITLE_REQUIRED_MESSAGE = 'Le titre est obligatoire.';
export const KANBAN_CREATED_MESSAGE = 'Ticket créé.';
export const KANBAN_CREATED_HIDDEN_MESSAGE =
  'Ticket créé, masqué par le filtre.';

export const KANBAN_SAVED_MESSAGE = 'Ticket enregistré.';
export const KANBAN_DELETED_MESSAGE = 'Ticket supprimé.';
export const KANBAN_GONE_MESSAGE = 'Ce ticket n’existe plus.';
export const KANBAN_MOVE_FAILED_MESSAGE =
  'Le ticket n’a pas été déplacé. Réessayez.';

export const KANBAN_COMMENT_REQUIRED_MESSAGE = 'Écrivez un commentaire.';
export const KANBAN_COMMENT_DELETED_MESSAGE = 'Commentaire supprimé.';

export const KANBAN_FILE_REMOVED_MESSAGE = 'Fichier retiré.';
export const KANBAN_DONE_REASON =
  'Ticket terminé : changez-le de colonne pour joindre un fichier.';

const FILE_TOO_LARGE = 'Ce fichier dépasse 50\u00a0Mo.';
const FILE_TYPE_REJECTED = `Type de fichier refusé. Formats admis : ${KANBAN_FILE_FORMATS.map(
  (format) => (format === 'jpg' ? 'JPEG' : format.toUpperCase()),
).join(', ')}.`;

/** Value of the file inputs: the accepted extensions. */
export const KANBAN_FILE_ACCEPT = KANBAN_FILE_FORMATS.map((format) =>
  format === 'jpg' ? '.jpg,.jpeg' : `.${format}`,
).join(',');

/** Why a chosen file cannot be sent, or `null`: checked before any upload. */
export function kanbanFileRefusal(file: File): string | null {
  if (kanbanFileFormatOf(file.name) === null) return FILE_TYPE_REJECTED;
  if (file.size > KANBAN_FILE_MAX_BYTES) return FILE_TOO_LARGE;
  return file.size === 0 ? 'Ce fichier est vide.' : null;
}

const UPLOAD_REFUSALS: Readonly<Record<string, string>> = {
  [KANBAN_ERROR_CODES.KANBAN_TICKET_DONE]: KANBAN_DONE_REASON,
  [KANBAN_ERROR_CODES.KANBAN_FILE_TOO_LARGE]: FILE_TOO_LARGE,
  [KANBAN_ERROR_CODES.KANBAN_FILE_TYPE_REJECTED]: FILE_TYPE_REJECTED,
  [KANBAN_ERROR_CODES.KANBAN_FILE_CONTENT_REJECTED]:
    'Le contenu du fichier ne correspond pas à son type.',
};

/** The storage limit as the gauge writes it, unbreakable. */
function limitText(limitBytes: number): string {
  return formatStorage(limitBytes).replace(' ', '\u00a0');
}

/** `limitBytes` is `null` while the board, which gives it, is not loaded. */
export function kanbanUploadErrorMessage(
  err: unknown,
  limitBytes: number | null,
): string {
  const code = apiErrorCode(err) ?? '';
  if (code === KANBAN_ERROR_CODES.STORAGE_FULL) {
    const limit = limitBytes === null ? 'la limite' : limitText(limitBytes);
    return `Espace plein : ce fichier ferait dépasser ${limit}. Retirez un fichier joint, sur ce ticket ou un autre, pour en ajouter un.`;
  }
  return UPLOAD_REFUSALS[code] ?? 'L’envoi a échoué. Réessayez.';
}

/** Why a file chosen at creation did not join the new ticket. */
export type KanbanMissingReason = 'full' | 'content' | 'failed';

export interface KanbanMissingFile {
  readonly name: string;
  readonly reason: KanbanMissingReason;
}

const MISSING_REASONS: Readonly<Record<KanbanMissingReason, string>> = {
  full: 'espace plein',
  content: 'contenu refusé',
  failed: 'l’envoi a échoué',
};

export function kanbanMissingReason(err: unknown): KanbanMissingReason {
  const code = apiErrorCode(err);
  if (code === KANBAN_ERROR_CODES.STORAGE_FULL) return 'full';
  return code === KANBAN_ERROR_CODES.KANBAN_FILE_CONTENT_REJECTED
    ? 'content'
    : 'failed';
}

/** The ticket is created: names the files it lacks, grouped by reason. */
export function kanbanPartialCreationMessage(
  missing: readonly KanbanMissingFile[],
  limitBytes: number | null,
): string {
  const limit = limitBytes === null ? '' : ` (${limitText(limitBytes)})`;
  const reasons = [...new Set(missing.map((file) => file.reason))];
  const groups = reasons.map((reason) => {
    const names = missing
      .filter((file) => file.reason === reason)
      .map((file) => `«\u00a0${file.name}\u00a0»`);
    const detail = reason === 'full' ? limit : '';
    return `sans ${names.join(' ni ')} : ${MISSING_REASONS[reason]}${detail}`;
  });
  return `Ticket créé ${groups.join(' ; ')}.`;
}

export function kanbanMovedMessage(status: KanbanStatus): string {
  return `Ticket déplacé dans «\u00a0${KANBAN_STATUS_LABELS[status]}\u00a0».`;
}

export const SAVE_FAILED_MESSAGE = 'L’enregistrement a échoué. Réessayez.';

const SAVE_REFUSALS: Readonly<Record<string, string>> = {
  [KANBAN_ERROR_CODES.KANBAN_TICKET_NOT_FOUND]: KANBAN_GONE_MESSAGE,
  [KANBAN_ERROR_CODES.KANBAN_COMMENT_NOT_FOUND]:
    'Ce commentaire n’existe plus.',
  [KANBAN_ERROR_CODES.KANBAN_FILE_NOT_FOUND]: 'Ce fichier n’existe plus.',
  [KANBAN_ERROR_CODES.KANBAN_ASSIGNEE_REJECTED]:
    'Seul un membre du bureau peut être assigné.',
};

export function kanbanSaveErrorMessage(err: unknown): string {
  return SAVE_REFUSALS[apiErrorCode(err) ?? ''] ?? SAVE_FAILED_MESSAGE;
}

export function isTicketGone(err: unknown): boolean {
  return apiErrorCode(err) === KANBAN_ERROR_CODES.KANBAN_TICKET_NOT_FOUND;
}
