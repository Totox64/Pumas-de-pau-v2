import { KANBAN_ERROR_CODES } from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';

/** User-facing messages of the Kanban. */
export const KANBAN_LOAD_FAILED_MESSAGE =
  'Le Kanban est indisponible pour le moment.';
export const KANBAN_TITLE_REQUIRED_MESSAGE = 'Le titre est obligatoire.';
export const KANBAN_CREATED_MESSAGE = 'Ticket créé.';
export const KANBAN_CREATED_HIDDEN_MESSAGE =
  'Ticket créé, masqué par le filtre.';

const SAVE_FAILED_MESSAGE = 'L’enregistrement a échoué. Réessayez.';

const SAVE_REFUSALS: Readonly<Record<string, string>> = {
  [KANBAN_ERROR_CODES.KANBAN_TICKET_NOT_FOUND]: 'Ce ticket n’existe plus.',
  [KANBAN_ERROR_CODES.KANBAN_ASSIGNEE_REJECTED]:
    'Seul un membre du bureau peut être assigné.',
};

export function kanbanSaveErrorMessage(err: unknown): string {
  return SAVE_REFUSALS[apiErrorCode(err) ?? ''] ?? SAVE_FAILED_MESSAGE;
}
