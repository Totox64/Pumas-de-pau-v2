import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  MonthDayCell,
  groupByDate,
  monthWeeks,
  visibleInDay,
} from '@pumas/event-calendar';
import {
  attendanceStatus,
  eventLabel,
  typeLabel,
  type EventDto,
  type EventListItemDto,
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  addMonths,
  formatDayLong,
  formatMonthTitle,
  monthOf,
  timeOf,
} from '@pumas/shared-contracts';
import {
  MY_STATUS_ICONS,
  eventStateIcon,
  myStatus,
} from '../../shared/officials/officials-display';
import type {
  EventStateIcon,
  MyStatus,
  MyStatusIcon,
} from '../../shared/officials/officials-display';
import { OfficialStatus } from '../../shared/officials/official-status';
import { AttendanceStatus } from '../../shared/attendance/attendance-status';
import { typeLabelShort } from './calendar';
import { eventTeamNames, otherTeamsLine } from './event-teams';
import { badgeQualifiers, readerStatuses } from './reader-statuses';

/** Dots shown for a day in compact mode and the number of events without a dot. */
interface DayDots {
  readonly shown: readonly EventListItemDto[];
  readonly more: number;
}
const NO_DOTS: DayDots = { shown: [], more: 0 };

/**
 * In-house month grid (CSS grid, Monday → Sunday; design screens 01 and 05),
 * without a calendar library (DT-022). Presentational: the page loads the
 * month's events and drives `month` / `selectedDay`.
 */
@Component({
  selector: 'app-events-month',
  imports: [
    NgTemplateOutlet,
    MatIconButton,
    MatIconModule,
    MonthDayCell,
    OfficialStatus,
    AttendanceStatus,
  ],
  templateUrl: './events-month.html',
  styleUrl: './events-month.scss',
})
export class EventsMonth {
  readonly month = input.required<string>();
  readonly events = input.required<readonly EventListItemDto[]>();
  readonly today = input.required<string>();
  readonly teamName = input.required<(id: string) => string>();
  readonly selectedDay = input.required<string | null>();
  readonly compact = input(false);
  readonly monthChange = output<string>();
  // eslint-disable-next-line @angular-eslint/no-output-native -- imposed interface (task 14 brief): selection of a pill/card, not the DOM `select` event.
  readonly select = output<EventListItemDto>();
  readonly dayClick = output<string>();

  protected readonly weekdaysLong = WEEKDAYS_LONG;
  protected readonly weekdaysShort = WEEKDAYS_SHORT;
  protected readonly timeOf = timeOf;
  protected readonly typeLabelShort = typeLabelShort;
  protected readonly typeLabel = typeLabel;
  protected readonly otherTeamsLine = otherTeamsLine;
  protected readonly formatDayLong = formatDayLong;

  /**
   * Displayed month: `linkedSignal` on `month()` so it is readable right after
   * a nav click, without waiting for the round trip via `monthChange` →
   * parent → input re-binding (cf. `drawerOpened` in `app.ts`). Resynchronises
   * as soon as the parent imposes a new month.
   */
  protected readonly displayMonth = linkedSignal({
    source: this.month,
    computation: (month: string) => month,
  });
  protected readonly title = computed(() =>
    formatMonthTitle(this.displayMonth()),
  );
  protected readonly weeks = computed(() =>
    monthWeeks(this.displayMonth(), this.today(), this.selectedDay()),
  );
  /** Items per day (`YYYY-MM-DD` → list), input order preserved. */
  protected readonly byDay = computed(() =>
    groupByDate(this.events(), (i) => i.event.startsAt),
  );
  /**
   * Compact: dots sorted "à répondre" first (otherwise input order), at most
   * 3 marks per day (readable in the cell); beyond that, 2 dots followed by
   * "+N". The day card lists everything.
   */
  protected readonly dotsByDay = computed(() => {
    const out = new Map<string, DayDots>();
    for (const [day, dayItems] of this.byDay()) {
      const urgentFirst = [...dayItems].sort(
        (a, b) => this.urgency(a) - this.urgency(b),
      );
      out.set(day, visibleInDay(urgentFirst));
    }
    return out;
  });
  protected readonly selectedEvents = computed(() =>
    this.selectedDay()
      ? (this.byDay().get(this.selectedDay() as string) ?? [])
      : [],
  );

  protected eventsOf(date: string): readonly EventListItemDto[] {
    return this.byDay().get(date) ?? [];
  }

  protected dotsOf(date: string): DayDots {
    return this.dotsByDay().get(date) ?? NO_DOTS;
  }

  /** 0 if the official must respond (priority dot), 1 otherwise. */
  private urgency(i: EventListItemDto): number {
    return readerStatuses(i).includes('to-answer') ? 0 : 1;
  }

  protected label(e: EventDto): string {
    return eventLabel(e, eventTeamNames(e, this.teamName()));
  }

  protected prev(): void {
    this.go(addMonths(this.displayMonth(), -1));
  }
  protected next(): void {
    this.go(addMonths(this.displayMonth(), 1));
  }
  protected goToday(): void {
    this.go(monthOf(this.today()));
  }

  private go(month: string): void {
    this.displayMonth.set(month);
    this.monthChange.emit(month);
  }

  protected pick(event: Event, i: EventListItemDto): void {
    event.stopPropagation();
    this.select.emit(i);
  }

  protected readonly statusOf = (i: EventListItemDto): MyStatus | null =>
    i.officials ? myStatus(i.officials) : null;
  /** Officials or attendance status of the reader, for the marks' colors. */
  protected readonly markStatusOf = (i: EventListItemDto): MyStatus | null =>
    readerStatuses(i).find((s) => s === 'to-answer') ??
    readerStatuses(i)[0] ??
    null;
  /** Role suffixes of the day card badges when the reader has both. */
  protected readonly qualifiers = badgeQualifiers;
  protected readonly hasStatus = (i: EventListItemDto): boolean =>
    readerStatuses(i).length > 0;
  protected readonly iconOf = eventStateIcon;
  /** Desktop pill (no badge): one icon, personal status wins over pending / lock / staffing. */
  protected readonly pillIconOf = (
    i: EventListItemDto,
  ): MyStatusIcon | EventStateIcon | null => {
    const s = this.statusOf(i) ?? attendanceStatus(i.attendance);
    return s ? MY_STATUS_ICONS[s] : this.iconOf(i);
  };
}
