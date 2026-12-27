import type { MatDialog } from '@angular/material/dialog';
import {
  EVENT_ERROR_CODES,
  eventLabel,
  typeLabel,
  type EventDto,
  type FollowingSessionsDto,
  dateOf,
  formatDayFull,
  formatDayLong,
  formatDayMonth,
  formatDayRange,
  timeOf,
} from '@pumas/shared-contracts';
import { catchError, of, switchMap, type Observable } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import {
  openConfirmDialog,
  type ConfirmDialogChoice,
  type ConfirmDialogData,
} from '../../shared/dialog/confirm-dialog';

/** Summary card of the event at stake. */
function eventDetail(
  event: EventDto,
  teamName: string,
): ConfirmDialogData['detail'] {
  const when = `${formatDayFull(dateOf(event.startsAt))}, ${timeOf(event.startsAt)} → ${timeOf(event.endsAt)}`;
  // An « Autre » event names its own teams, on their own line, if any.
  const teams =
    event.type === 'autre'
      ? event.teams.map((team) => team.name).join(', ')
      : null;
  return {
    badge: {
      label: typeLabel(event.type),
      strong: event.type === 'match',
      ...(event.type === 'autre' ? { outline: true } : {}),
    },
    heading: eventLabel(event, teamName),
    lines: [
      ...(teams === null
        ? [`${when} · ${teamName}`]
        : [when, ...(teams ? [teams] : [])]),
      ...(event.location ? [event.location] : []),
    ],
  };
}

/** What a deleted event is removed from. */
function calendarOf(event: EventDto): string {
  if (event.type !== 'autre') return "de l'équipe";
  if (event.teams.length === 0) return 'du club';
  return event.teams.length === 1
    ? "de l'équipe"
    : `de ses ${event.teams.length} équipes`;
}

/**
 * `DELETE /events/:id[/suivantes]` answers 204 or 200, 404 EVENT_NOT_FOUND (an
 * out-of-scope event is masked as 404), 409 MATCH_LOCKED or 409 NOT_IN_SERIES.
 * Already deleted elsewhere means the intent is met, so the parent list drops
 * the ghost row.
 */
function deleteFailureMessage(err: unknown): string | null {
  switch (apiErrorCode(err)) {
    case EVENT_ERROR_CODES.EVENT_NOT_FOUND:
      return null;
    case EVENT_ERROR_CODES.MATCH_LOCKED:
      return 'Match verrouillé : déverrouillez la liste des officiels avant de supprimer.';
    case EVENT_ERROR_CODES.NOT_IN_SERIES:
      return "Cette séance ne fait plus partie d'une série. Rechargez la page.";
    default:
      return 'La suppression a échoué. Réessayez.';
  }
}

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
  return {
    title: 'Supprimer cet évènement ?',
    paragraphs: [
      `L'évènement est retiré du calendrier ${calendarOf(event)}. Cette action est définitive.`,
    ],
    detail: eventDetail(event, teamName),
    confirmLabel: 'Supprimer',
    action: () => events.remove(event.id),
    failureMessage: deleteFailureMessage,
  };
}

/**
 * The session is gone, but the following ones may remain: unlike a single
 * deletion, the intent is not met, so a 404 must not read as a success.
 */
function followingFailureMessage(err: unknown): string | null {
  return apiErrorCode(err) === EVENT_ERROR_CODES.EVENT_NOT_FOUND
    ? "Cette séance n'existe plus. Rechargez la page pour voir la série à jour."
    : deleteFailureMessage(err);
}

/** "This session and the following ones"; without figures when the summary is missing. */
function followingChoice(
  event: EventDto,
  sessions: FollowingSessionsDto | null,
  action: () => Observable<unknown>,
): ConfirmDialogChoice {
  const label = 'Cette séance et les suivantes';
  const date = dateOf(event.startsAt);
  const kept = `Les séances antérieures au ${formatDayMonth(date)} sont conservées. Cette action est définitive.`;
  if (sessions && sessions.count > 1) {
    const range = formatDayRange(
      dateOf(sessions.firstStartsAt),
      dateOf(sessions.lastStartsAt),
    );
    return {
      key: 'following',
      label,
      sub: `${sessions.count} séances, ${range}`,
      paragraphs: [
        `Les ${sessions.count} séances sont retirées du calendrier. ${kept}`,
      ],
      confirmLabel: `Supprimer ${sessions.count} séances`,
      action,
      failureMessage: followingFailureMessage,
    };
  }
  return {
    key: 'following',
    label,
    sub: sessions
      ? 'Cette seule séance'
      : 'Toutes les séances à partir de celle-ci',
    paragraphs: [
      `Cette séance et les suivantes sont retirées du calendrier. ${kept}`,
    ],
    confirmLabel: sessions ? 'Supprimer' : 'Supprimer les séances',
    action,
    failureMessage: followingFailureMessage,
  };
}

/** Delete confirmation of a session of a series: the session alone, or with the following ones. */
function seriesDeleteConfirmation(
  event: EventDto,
  teamName: string,
  events: SeriesDeleteApi,
  sessions: FollowingSessionsDto | null,
): ConfirmDialogData {
  return {
    title: 'Supprimer cet entraînement ?',
    detail: eventDetail(event, teamName),
    confirmLabel: 'Supprimer',
    choice: {
      label: 'Portée de la suppression',
      initial: 'one',
      options: [
        {
          key: 'one',
          label: 'Cette séance',
          sub: `${formatDayLong(dateOf(event.startsAt))} uniquement`,
          paragraphs: [
            "La séance est retirée du calendrier de l'équipe. Les autres séances de la série ne changent pas. Cette action est définitive.",
          ],
          confirmLabel: 'Supprimer',
          action: () => events.remove(event.id),
        },
        followingChoice(event, sessions, () =>
          events.removeFollowing(event.id),
        ),
      ],
    },
    failureMessage: deleteFailureMessage,
  };
}

interface SeriesDeleteApi {
  remove(id: string): Observable<void>;
  removeFollowing(id: string): Observable<void>;
  following(id: string): Observable<FollowingSessionsDto>;
}

/**
 * Opens the right confirmation for an event; emits `true` once deleted. A
 * session of a series first reads what "the following ones" cover: if that
 * fails, the dialog still opens, without figures.
 */
export function openEventDelete(
  dialog: MatDialog,
  event: EventDto,
  teamName: string,
  events: SeriesDeleteApi,
): Observable<boolean> {
  if (!event.seriesId)
    return openConfirmDialog(
      dialog,
      eventDeleteConfirmation(event, teamName, events),
    );
  return events.following(event.id).pipe(
    catchError(() => of(null)),
    switchMap((sessions) =>
      openConfirmDialog(
        dialog,
        seriesDeleteConfirmation(event, teamName, events, sessions),
      ),
    ),
  );
}
