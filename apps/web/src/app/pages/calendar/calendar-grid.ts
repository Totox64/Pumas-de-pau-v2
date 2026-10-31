import { Component, computed, input, output } from '@angular/core';
import {
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  formatDayLong,
  monthCells,
  timeOf,
  typeLabel,
  type PublicEventDto,
} from '@pumas/shared-contracts';
import { showTeam } from '../../shared/event-format';
import { DAY_OVERFLOW_THRESHOLD, visibleInCell } from './calendar-state';

const NO_EVENTS: readonly PublicEventDto[] = [];

@Component({
  selector: 'app-calendar-grid',
  templateUrl: './calendar-grid.html',
  styleUrl: './calendar-grid.scss',
})
export class CalendarGrid {
  readonly month = input.required<string>();
  readonly today = input.required<string>();
  readonly byDate =
    input.required<ReadonlyMap<string, readonly PublicEventDto[]>>();
  readonly selectedDay = input<string | null>(null);
  readonly compact = input(false);

  readonly selectDay = output<string>();
  readonly openEvent = output<PublicEventDto>();

  protected readonly weekdays = WEEKDAYS_SHORT.map((short, i) => ({
    short,
    long: WEEKDAYS_LONG[i],
  }));
  protected readonly typeLabel = typeLabel;
  protected readonly timeOf = timeOf;
  protected readonly showTeam = showTeam;

  protected readonly weeks = computed(() => {
    const cells = monthCells(this.month()).map(({ date, inMonth }) => {
      const events = inMonth
        ? (this.byDate().get(date) ?? NO_EVENTS)
        : NO_EVENTS;
      const { shown, more } = visibleInCell(events);
      return {
        date,
        inMonth,
        day: Number(date.slice(8)),
        count: events.length,
        shown,
        more,
        // Compact mode: one dot per event up to the threshold, otherwise the
        // same events as the extended cell followed by "+N".
        dots: events.length <= DAY_OVERFLOW_THRESHOLD ? events : shown,
      };
    });
    const weeks: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  });

  protected dayLabel(date: string, count: number): string {
    const label = formatDayLong(date);
    if (count === 0) return label;
    return `${label}, ${count} événement${count > 1 ? 's' : ''}`;
  }

  protected moreLabel(date: string, count: number): string {
    const label = formatDayLong(date);
    return `Voir les ${count} événements du ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  }
}
