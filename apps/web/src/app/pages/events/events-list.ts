import { Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  pendingFacets,
  type EventDto,
  type EventListItemDto,
} from '@pumas/shared-contracts';
import {
  PENDING_ICON,
  myStatus,
  officialsLine as officialsLineOf,
} from '../../shared/officials/officials-display';
import type { MyStatus } from '../../shared/officials/officials-display';
import { StatutOfficiel } from '../../shared/officials/statut-officiel';
import {
  dateOf,
  eventLabel,
  formatDayLong,
  formatDayShort,
  groupByDay,
  timeOf,
  typeLabel,
  typeLabelShort,
} from './calendrier';

/**
 * Chronological list grouped by day (design screens 02 / 05). Purely
 * presentational: receives event items already sorted and filtered by the
 * page.
 */
@Component({
  selector: 'app-events-list',
  imports: [MatIconModule, StatutOfficiel],
  templateUrl: './events-list.html',
  styleUrl: './events-list.scss',
})
export class EventsList {
  readonly events = input.required<readonly EventListItemDto[]>();
  readonly today = input.required<string>();
  readonly teamName = input.required<(id: string) => string>();
  readonly compact = input(false);
  // eslint-disable-next-line @angular-eslint/no-output-native -- interface imposed (brief task 13): row/card selection, not the DOM `select` event.
  readonly select = output<EventListItemDto>();

  protected readonly groups = computed(() =>
    groupByDay(this.events(), (i) => dateOf(i.event.startsAt)),
  );
  protected readonly typeLabel = typeLabel;
  protected readonly typeLabelShort = typeLabelShort;
  protected readonly timeOf = timeOf;
  protected readonly formatDayLong = formatDayLong;
  protected readonly formatDayShort = formatDayShort;

  protected label(e: EventDto): string {
    return eventLabel(e, this.teamName()(e.teamId));
  }

  /** "Place · RDV 18:40", each part only when provided. */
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
  /**
   * One icon: personal status (chip) wins, then the event's global "à valider"
   * state (`pendingFacets`, any facet), then lock, then insufficient staffing.
   */
  protected readonly iconOf = (
    i: EventListItemDto,
  ): typeof PENDING_ICON | 'lock' | 'warning' | null => {
    if (this.statusOf(i)) return null;
    if (pendingFacets(i.event).length > 0) return PENDING_ICON;
    if (!i.officials) return null;
    if (i.officials.locked) return 'lock';
    return i.officials.staffing === 'insufficient' ? 'warning' : null;
  };
  protected readonly officialsLine = (i: EventListItemDto): string =>
    i.officials ? officialsLineOf(i.officials) : '';
}
