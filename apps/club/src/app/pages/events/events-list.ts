import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  eventLabel,
  typeLabel,
  type EventDto,
  type EventListItemDto,
  dateOf,
  formatDayLong,
  formatDayShort,
  timeOf,
} from '@pumas/shared-contracts';
import {
  eventStateIcon,
  type EventStateIcon,
  myStatus,
  officialsLine as officialsLineOf,
} from '../../shared/officials/officials-display';
import type { MyStatus } from '../../shared/officials/officials-display';
import { OfficialStatus } from '../../shared/officials/official-status';
import { AttendanceStatus } from '../../shared/attendance/attendance-status';
import { badgeQualifiers, readerStatuses } from './reader-statuses';
import { groupByDay, typeLabelShort } from './calendar';
import { eventTeamColumn, eventTeamNames, otherTeamsLine } from './event-teams';

/**
 * Chronological list grouped by day (design screens 02 / 05), headed by the
 * "À traiter" block whose rows carry their date. Purely presentational:
 * receives event items already sorted, filtered and split by the page.
 */
@Component({
  selector: 'app-events-list',
  imports: [NgTemplateOutlet, MatIconModule, OfficialStatus, AttendanceStatus],
  templateUrl: './events-list.html',
  styleUrl: './events-list.scss',
})
export class EventsList {
  readonly events = input.required<readonly EventListItemDto[]>();
  /** Events to deal with, shown before the days (not repeated in them). */
  readonly toDo = input<readonly EventListItemDto[]>([]);
  readonly today = input.required<string>();
  readonly teamName = input.required<(id: string) => string>();
  readonly compact = input(false);
  readonly officialsAdmin = input(false);
  // eslint-disable-next-line @angular-eslint/no-output-native -- imposed interface (task 13 brief): selection of a row/card, not the DOM `select` event.
  readonly select = output<EventListItemDto>();

  protected readonly groups = computed(() =>
    groupByDay(this.events(), (i) => dateOf(i.event.startsAt)),
  );
  protected readonly typeLabel = typeLabel;
  protected readonly typeLabelShort = typeLabelShort;
  protected readonly eventTeamColumn = eventTeamColumn;
  protected readonly otherTeamsLine = otherTeamsLine;
  protected readonly timeOf = timeOf;
  protected readonly formatDayLong = formatDayLong;
  protected readonly formatDayShort = formatDayShort;

  protected label(e: EventDto): string {
    return eventLabel(e, eventTeamNames(e, this.teamName()));
  }

  /** "Lieu · RDV 18:40", each part only if provided. */
  protected details(e: EventDto): string {
    const parts = [
      e.location,
      e.meetingAt ? `RDV ${timeOf(e.meetingAt)}` : null,
    ].filter((p): p is string => !!p);
    return parts.join(' · ');
  }

  protected isToday(date: string): boolean {
    return date === this.today();
  }

  protected dayOf(e: EventDto): string {
    return dateOf(e.startsAt);
  }

  protected readonly statusOf = (i: EventListItemDto): MyStatus | null =>
    i.officials ? myStatus(i.officials) : null;
  /** A status badge (officials or attendance) replaces the type badge. */
  protected readonly hasStatus = (i: EventListItemDto): boolean =>
    readerStatuses(i).length > 0;
  /** Role suffixes of the badges when the reader has both. */
  protected readonly qualifiers = badgeQualifiers;
  protected readonly iconOf = (i: EventListItemDto): EventStateIcon | null =>
    eventStateIcon(i, this.officialsAdmin());
  protected readonly officialsLine = (i: EventListItemDto): string =>
    i.officials ? officialsLineOf(i.officials) : '';
}
