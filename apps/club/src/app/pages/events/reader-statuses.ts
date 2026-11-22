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
