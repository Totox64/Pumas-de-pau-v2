import { Location } from '@angular/common';
import {
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { groupByDate } from '@pumas/event-calendar';
import {
  clubToday,
  formatMonthName,
  formatMonthTitle,
  monthOf,
  publicCalendarMonths,
  type PublicEventDto,
} from '@pumas/shared-contracts';
import { catchError, filter, map, of, startWith, switchMap } from 'rxjs';
import { PublicEventsApi } from '../../core/api/public-events-api';
import { injectIsCompact } from '../../shared/breakpoints';
import { CalendarGrid } from './calendar-grid';
import {
  ALL_TEAMS,
  defaultSelectedDay,
  filterByTeam,
  monthNavigation,
  teamOptions,
  type TeamFilter,
} from './calendar-state';
import { DayList } from './day-list';
import {
  EventDetailDialog,
  eventDetailDialogConfig,
} from './event-detail-dialog';

type CalendarState =
  | { kind: 'loading' }
  | { kind: 'ok'; events: readonly PublicEventDto[] }
  | { kind: 'error' };

const CALENDAR_PATH = '/calendrier';
const NO_EVENTS: readonly PublicEventDto[] = [];

@Component({
  selector: 'app-calendar-page',
  imports: [CalendarGrid, DayList, MatIcon, MatIconButton],
  templateUrl: './calendar-page.html',
  styleUrl: './calendar-page.scss',
})
export class CalendarPage {
  private readonly api = inject(PublicEventsApi);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly nextMonth = viewChild.required('nextMonth', {
    read: ElementRef<HTMLButtonElement>,
  });

  protected readonly today = signal(clubToday());
  protected readonly compact = injectIsCompact();
  protected readonly month = signal(monthOf(this.today()));
  protected readonly state = signal<CalendarState>({ kind: 'loading' });
  protected readonly team = signal<TeamFilter>(ALL_TEAMS);
  protected readonly selectedDay = signal(this.today());

  protected readonly title = computed(() => {
    const { name, year } = formatMonthTitle(this.month());
    return `${name} ${year}`;
  });
  // Lower case, for use inside a sentence (the heading is capitalised).
  protected readonly monthPhrase = computed(
    () => `${formatMonthName(this.month())} ${this.month().slice(0, 4)}`,
  );
  protected readonly navigation = computed(() =>
    monthNavigation(this.month(), this.today()),
  );
  private readonly loaded = computed(() => {
    const state = this.state();
    return state.kind === 'ok' ? state.events : NO_EVENTS;
  });
  protected readonly teams = computed(() =>
    teamOptions(this.loaded(), this.team()),
  );
  private readonly filtered = computed(() =>
    filterByTeam(this.loaded(), this.team()),
  );
  protected readonly byDate = computed(() =>
    groupByDate(this.filtered(), (event) => event.startsAt),
  );
  protected readonly dayEvents = computed(
    () => this.byDate().get(this.selectedDay()) ?? NO_EVENTS,
  );
  protected readonly banner = computed(() => {
    const state = this.state();
    if (state.kind === 'error') return 'error';
    if (state.kind === 'loading' || this.filtered().length > 0) return null;
    return this.loaded().length === 0 ? 'month' : 'team';
  });

  constructor() {
    this.applyRouteTeam();
    // `selectTeam` writes the URL behind the Router's back, so a navigation to
    // the same page (the menu entry) is the only signal that the URL changed:
    // the page shows the team the URL says.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.applyRouteTeam();
        this.resetSelectedDay();
      });

    // `catchError` sits inside `switchMap` so a failed month does not end the
    // stream; `switchMap` drops the response of a superseded month.
    toObservable(this.month)
      .pipe(
        switchMap((month) =>
          this.api.month(month).pipe(
            map(({ events }): CalendarState => ({ kind: 'ok', events })),
            catchError(() => of<CalendarState>({ kind: 'error' })),
            startWith<CalendarState>({ kind: 'loading' }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((state) => {
        this.state.set(state);
        this.resetSelectedDay();
      });
  }

  protected goToMonth(month: string | null): void {
    if (month !== null) this.showMonth(month);
  }

  protected goToToday(): void {
    this.showMonth(monthOf(clubToday()));
    // Same month after a stale tab: `month` does not emit, the day stays stale.
    this.resetSelectedDay();
    // This button disappears on the current month: keep the keyboard user in
    // the navigation.
    this.nextMonth().nativeElement.focus();
  }

  protected onTeamChange(event: Event): void {
    const { value } = event.target as HTMLSelectElement;
    this.selectTeam(value === '' ? ALL_TEAMS : value);
  }

  protected selectTeam(team: TeamFilter): void {
    this.team.set(team);
    this.location.replaceState(
      CALENDAR_PATH,
      team === null ? '' : `equipe=${encodeURIComponent(team)}`,
    );
    this.resetSelectedDay();
  }

  protected selectDay(day: string): void {
    this.selectedDay.set(day);
  }

  protected openEvent(event: PublicEventDto): void {
    this.dialog.open(
      EventDetailDialog,
      eventDetailDialogConfig(event, this.compact()),
    );
  }

  // A tab can stay open across a month change, and the API rejects a past month.
  private showMonth(month: string): void {
    const today = clubToday();
    const { first } = publicCalendarMonths(today);
    this.today.set(today);
    this.month.set(month < first ? first : month);
  }

  private applyRouteTeam(): void {
    const teamParam = this.route.snapshot.queryParamMap.get('equipe');
    if (teamParam === '') this.location.replaceState(CALENDAR_PATH, '');
    this.team.set(teamParam === '' ? null : teamParam);
  }

  private resetSelectedDay(): void {
    this.selectedDay.set(
      defaultSelectedDay(this.month(), this.today(), [...this.byDate().keys()]),
    );
  }
}
