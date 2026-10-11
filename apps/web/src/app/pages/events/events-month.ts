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
  pendingFacets,
  type EventDto,
  type EventListItemDto,
} from '@pumas/shared-contracts';
import {
  MY_STATUS_ICONS,
  PENDING_ICON,
  myStatus,
} from '../../shared/officials/officials-display';
import type {
  MyStatus,
  MyStatusIcon,
} from '../../shared/officials/officials-display';
import { StatutOfficiel } from '../../shared/officials/statut-officiel';
import {
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  addMonths,
  dateOf,
  eventLabel,
  formatDayLong,
  formatMonthTitle,
  monthCells,
  monthOf,
  timeOf,
  typeLabelShort,
} from './calendrier';

/** Maximum number of marks (dots or "+N") per day in compact mode. */
const MAX_DOTS = 3;

/** Dots shown for a day in compact mode and number of events without a dot. */
interface DayDots {
  readonly shown: readonly EventListItemDto[];
  readonly hidden: number;
}
const NO_DOTS: DayDots = { shown: [], hidden: 0 };

/**
 * In-house month grid (CSS grid, Monday → Sunday; design screens 01 and
 * 05), no calendar library (DT-022). Presentational: the page loads the
 * month's events and drives `month` / `selectedDay`.
 */
@Component({
  selector: 'app-events-month',
  imports: [MatIconButton, MatIconModule, StatutOfficiel],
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
  // eslint-disable-next-line @angular-eslint/no-output-native -- interface imposed (brief task 14): pill/card selection, not the DOM `select` event.
  readonly select = output<EventListItemDto>();
  readonly dayClick = output<string>();

  protected readonly weekdaysLong = WEEKDAYS_LONG;
  protected readonly weekdaysShort = WEEKDAYS_SHORT;
  protected readonly timeOf = timeOf;
  protected readonly typeLabelShort = typeLabelShort;
  protected readonly formatDayLong = formatDayLong;

  /**
   * Displayed month: `linkedSignal` on `month()` so it updates right after a
   * nav click, without waiting for the round trip through `monthChange` →
   * parent → input re-binding (see `drawerOpened` in `app.ts`). Resyncs as
   * soon as the parent imposes a new month.
   */
  protected readonly displayMonth = linkedSignal({
    source: this.month,
    computation: (month: string) => month,
  });
  protected readonly title = computed(() =>
    formatMonthTitle(this.displayMonth()),
  );
  protected readonly cells = computed(() => monthCells(this.displayMonth()));
  /** Items per day (`YYYY-MM-DD` → list), input order preserved. */
  protected readonly byDay = computed(() => {
    const map = new Map<string, EventListItemDto[]>();
    for (const i of this.events()) {
      const d = dateOf(i.event.startsAt);
      map.set(d, [...(map.get(d) ?? []), i]);
    }
    return map;
  });
  /**
   * Compact: dots sorted "to answer" first (otherwise input order), at most
   * 3 marks per day (readable in the cell); beyond that, 2 dots followed by
   * "+N". The day card lists everything.
   */
  protected readonly dotsByDay = computed(() => {
    const out = new Map<string, DayDots>();
    for (const [day, list] of this.byDay()) {
      const urgentFirst = [...list].sort(
        (a, b) => this.urgency(a) - this.urgency(b),
      );
      const shown =
        list.length <= MAX_DOTS
          ? urgentFirst
          : urgentFirst.slice(0, MAX_DOTS - 1);
      out.set(day, { shown, hidden: list.length - shown.length });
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

  /** 0 when the official must answer (priority dot), 1 otherwise. */
  private urgency(i: EventListItemDto): number {
    return this.statusOf(i) === 'a-repondre' ? 0 : 1;
  }

  protected label(e: EventDto): string {
    return eventLabel(e, this.teamName()(e.teamId));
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
  /** Desktop pill (no badge): one icon, personal status wins over pending / lock / staffing. */
  protected readonly pillIconOf = (
    i: EventListItemDto,
  ): MyStatusIcon | typeof PENDING_ICON | 'lock' | 'warning' | null => {
    const status = this.statusOf(i);
    return status ? MY_STATUS_ICONS[status] : this.iconOf(i);
  };
}
