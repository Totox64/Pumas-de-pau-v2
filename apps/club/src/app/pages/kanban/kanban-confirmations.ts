import type { Observable } from 'rxjs';
import {
  KANBAN_STATUS_LABELS,
  type KanbanTicketDetailDto,
} from '@pumas/shared-contracts';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import {
  SAVE_FAILED_MESSAGE,
  isTicketGone,
  kanbanSaveErrorMessage,
} from './kanban-messages';

function counted(count: number, one: string, many: string): string | null {
  if (count === 0) return null;
  return count === 1 ? `son ${one}` : `ses ${count} ${many}`;
}

function consequence({ comments, files }: KanbanTicketDetailDto): string {
  const lost = [
    counted(comments.length, 'commentaire', 'commentaires'),
    counted(files.length, 'fichier', 'fichiers'),
  ].filter((part) => part !== null);
  if (lost.length === 0) return 'Le ticket est supprimé définitivement.';
  const link = lost.length > 1 ? ', ' : ' et ';
  return `Le ticket${link}${lost.join(' et ')} sont supprimés définitivement.`;
}

/** Delete confirmation of a ticket (shared dialog, DT-047). */
export function deleteTicketConfirmation(
  ticket: KanbanTicketDetailDto,
  action: () => Observable<unknown>,
): ConfirmDialogData {
  return {
    tone: 'danger',
    kicker: 'Suppression',
    title: 'Supprimer le ticket ?',
    detail: {
      heading: ticket.title,
      lines: [KANBAN_STATUS_LABELS[ticket.status]],
    },
    paragraphs: [consequence(ticket)],
    confirmLabel: 'Supprimer',
    action,
    // Already deleted elsewhere: the intent is met.
    failureMessage: (err) => (isTicketGone(err) ? null : SAVE_FAILED_MESSAGE),
  };
}

/** Delete confirmation of one's own comment (shared dialog, DT-047). */
export function deleteCommentConfirmation(
  action: () => Observable<unknown>,
): ConfirmDialogData {
  return {
    tone: 'danger',
    kicker: 'Suppression',
    title: 'Supprimer le commentaire ?',
    paragraphs: ['Votre commentaire est supprimé définitivement.'],
    confirmLabel: 'Supprimer',
    action,
    // The ticket is gone: its dialog closes and says so itself.
    failureMessage: (err) =>
      isTicketGone(err) ? null : kanbanSaveErrorMessage(err),
  };
}

/** Removal confirmation of a file of a ticket (shared dialog, DT-047). */
export function removeFileConfirmation(
  fileName: string,
  action: () => Observable<unknown>,
): ConfirmDialogData {
  return {
    tone: 'danger',
    kicker: 'Suppression',
    title: 'Retirer le fichier ?',
    detail: { heading: fileName, lines: [] },
    paragraphs: ['Le fichier est supprimé définitivement.'],
    confirmLabel: 'Retirer',
    action,
    // The ticket is gone: its dialog closes and says so itself.
    failureMessage: (err) =>
      isTicketGone(err) ? null : kanbanSaveErrorMessage(err),
  };
}
