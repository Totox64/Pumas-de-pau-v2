import {
  attendanceStatus,
  type EventListItemDto,
} from '@pumas/shared-contracts';
import {
  myStatus,
  type MyStatus,
} from '../../shared/officials/officials-display';

/**
 * Statuses of an event for the reader: the officials one (only for a reader
 * with officials access) and the attendance one, those that are not null.
 */
export function readerStatuses(item: EventListItemDto): readonly MyStatus[] {
  return [
    item.officials ? myStatus(item.officials) : null,
    attendanceStatus(item.attendance),
  ].filter((s): s is MyStatus => s !== null);
}

/** The reader still has something to answer (presence or officials). */
export function needsAnswer(item: EventListItemDto): boolean {
  return readerStatuses(item).includes('to-answer');
}

/**
 * The event asks the reader for an answer they can give, or already holds one:
 * attendance (theirs or a child's) or officials. Not derived from
 * `readerStatuses`, which merges several people into one status and ignores
 * whether an answer can still be given.
 */
export function concernsReader(item: EventListItemDto): boolean {
  const mine = item.officials?.mine;
  return (
    (item.attendance?.answers.some((a) => a.canAnswer || a.status !== null) ??
      false) ||
    (!!mine && (mine.canRespond || mine.response !== null))
  );
}

/** Match whose officials facet is still pending (the facet's own indicator). */
export function awaitsValidation(item: EventListItemDto): boolean {
  return !!item.officials && !item.officials.validated;
}

const PLAYER_QUALIFIER = 'Joueur';
const OFFICIAL_QUALIFIER = 'Officiel';

/** Role shown by each status badge instead of its status; `null` keeps the full label. */
export interface BadgeQualifiers {
  readonly attendance: string | null;
  readonly official: string | null;
}

const NO_QUALIFIERS: BadgeQualifiers = { attendance: null, official: null };

/**
 * Roles, only when the reader gets both an attendance and an officials badge
 * on the event (otherwise there is no doubt): each badge then shows its role
 * so that both fit on the time line, the status being carried by color and
 * icon. The attendance one names the player: "Joueur" for the reader, the
 * child's first name for a single child, none (full label) when it covers
 * several people.
 */
export function badgeQualifiers(item: EventListItemDto): BadgeQualifiers {
  if (readerStatuses(item).length < 2) return NO_QUALIFIERS;
  const answers = item.attendance?.answers ?? [];
  return {
    attendance:
      answers.length === 1
        ? (answers[0].childFirstName ?? PLAYER_QUALIFIER)
        : null,
    official: OFFICIAL_QUALIFIER,
  };
}
