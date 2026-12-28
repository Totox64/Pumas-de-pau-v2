import { Component, computed, input, output } from '@angular/core';
import { MonthDayCell, monthWeeks, visibleInDay } from '@pumas/event-calendar';
import {
  WEEKDAYS_LONG,
  formatDayLong,
  timeOf,
  typeLabel,
  type PublicEventDto,
} from '@pumas/shared-contracts';
import { showTeam, titleBesideTeam } from '../../shared/event-format';

const NO_EVENTS: readonly PublicEventDto[] = [];

@Component({
  selector: 'app-calendar-grid',
  imports: [MonthDayCell],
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
  readonly loading = input(false);

  readonly selectDay = output<string>();
  readonly openEvent = output<PublicEventDto>();

  protected readonly weekdays = computed(() =>
    WEEKDAYS_LONG.map((long) => ({
      long,
      label: this.compact() ? long.slice(0, 2) : long,
    })),
  );
  protected readonly timeOf = timeOf;
  protected readonly titleBesideTeam = titleBesideTeam;

  protected readonly weeks = computed(() =>
    monthWeeks(this.month(), this.today(), this.selectedDay()).map((week) =>
      week.map((day) => {
        const events = day.inMonth
          ? (this.byDate().get(day.date) ?? NO_EVENTS)
          : NO_EVENTS;
        return { day, count: events.length, ...visibleInDay(events) };
      }),
    ),
  );

  protected dayLabel(date: string, count: number): string {
    const label = formatDayLong(date);
    if (count === 0) return label;
    return `${label}, ${count} évènement${count > 1 ? 's' : ''}`;
  }

  protected eventLabel(event: PublicEventDto): string {
    const parts = [
      timeOf(event.startsAt),
      event.title,
      typeLabel(event.type),
      ...(showTeam(event) ? [event.teamName] : []),
    ];
    return parts.join(', ');
  }

  protected open(date: string, event: PublicEventDto): void {
    this.selectDay.emit(date);
    this.openEvent.emit(event);
  }
}
