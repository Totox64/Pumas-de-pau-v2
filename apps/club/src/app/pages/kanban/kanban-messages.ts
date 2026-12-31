import {
  KANBAN_ERROR_CODES,
  KANBAN_STATUS_LABELS,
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

export function kanbanMovedMessage(status: KanbanStatus): string {
  return `Ticket déplacé dans «\u00a0${KANBAN_STATUS_LABELS[status]}\u00a0».`;
}

export const SAVE_FAILED_MESSAGE = 'L’enregistrement a échoué. Réessayez.';

const SAVE_REFUSALS: Readonly<Record<string, string>> = {
  [KANBAN_ERROR_CODES.KANBAN_TICKET_NOT_FOUND]: KANBAN_GONE_MESSAGE,
  [KANBAN_ERROR_CODES.KANBAN_COMMENT_NOT_FOUND]:
    'Ce commentaire n’existe plus.',
  [KANBAN_ERROR_CODES.KANBAN_ASSIGNEE_REJECTED]:
    'Seul un membre du bureau peut être assigné.',
};

export function kanbanSaveErrorMessage(err: unknown): string {
  return SAVE_REFUSALS[apiErrorCode(err) ?? ''] ?? SAVE_FAILED_MESSAGE;
}

export function isTicketGone(err: unknown): boolean {
  return apiErrorCode(err) === KANBAN_ERROR_CODES.KANBAN_TICKET_NOT_FOUND;
}
