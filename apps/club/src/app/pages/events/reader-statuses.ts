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

export const PLAYER_QUALIFIER = 'Joueur';
export const OFFICIAL_QUALIFIER = 'Officiel';

/** Role suffix of each status badge; `null` keeps the bare label. */
export interface BadgeQualifiers {
  readonly attendance: string | null;
  readonly official: string | null;
}

const NO_QUALIFIERS: BadgeQualifiers = { attendance: null, official: null };

/**
 * Role suffixes, only when the reader gets both an attendance and an
 * officials badge on the event (otherwise there is no doubt). The attendance
 * one names the player: "Joueur" for the reader, the child's first name for
 * a single child, none when it covers several people.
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
