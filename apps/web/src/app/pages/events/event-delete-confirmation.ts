import { EVENT_ERROR_CODES, type EventDto } from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import {
  dateOf,
  eventLabel,
  formatDayFull,
  timeOf,
  typeLabel,
} from './calendar';

/**
 * Delete confirmation of an event (design screen 04, shared dialog DT-047):
 * no typed word, the stakes are lower than for an account. The dialog runs
 * the `DELETE` itself and keeps any failure inline.
 */
export function eventDeleteConfirmation(
  event: EventDto,
  teamName: string,
  events: { remove(id: string): Observable<void> },
): ConfirmDialogData {
  const when = `${formatDayFull(dateOf(event.startsAt))}, ${timeOf(event.startsAt)} → ${timeOf(event.endsAt)}`;
  return {
    title: 'Supprimer cet événement ?',
    paragraphs: [
      "L'événement est retiré du calendrier de l'équipe. Cette action est définitive.",
    ],
    detail: {
      badge: { label: typeLabel(event.type), strong: event.type === 'match' },
      heading: eventLabel(event, teamName),
      lines: [
        `${when} · ${teamName}`,
        ...(event.location ? [event.location] : []),
      ],
    },
    confirmLabel: 'Supprimer',
    action: () => events.remove(event.id),
    // `DELETE /events/:id` answers 204, 404 EVENT_NOT_FOUND (an out-of-scope
    // event is masked as 404) or 409 MATCH_LOCKED. Already deleted elsewhere
    // means the intent is met, so the parent list drops the ghost row.
    failureMessage: (err) => {
      switch (apiErrorCode(err)) {
        case EVENT_ERROR_CODES.EVENT_NOT_FOUND:
          return null;
        case EVENT_ERROR_CODES.MATCH_LOCKED:
          return 'Match verrouillé : déverrouillez la liste des officiels avant de supprimer.';
        default:
          return 'La suppression a échoué. Réessayez.';
      }
    },
  };
}
