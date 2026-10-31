import { Location } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect } from '@angular/material/select';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import {
  clubToday,
  formatMonthName,
  formatMonthTitle,
  monthOf,
  type PublicEventDto,
} from '@pumas/shared-contracts';
import { catchError, filter, map, of, startWith, switchMap } from 'rxjs';
import { PublicEventsApi } from '../../core/api/public-events-api';
import { injectIsCompact } from '../../shared/breakpoints';
import { CalendarGrid } from './calendar-grid';
import {
  defaultSelectedDay,
  eventsByDate,
  filterByTeam,
  monthNavigation,
  teamOptions,
  type TeamFilter,
} from './calendar-state';
import { DayList } from './day-list';
import { EventDetailDialog } from './event-detail-dialog';

type CalendarState =
  | { kind: 'loading' }
  | { kind: 'ok'; events: readonly PublicEventDto[] }
  | { kind: 'error' };

const CALENDAR_PATH = '/calendrier';
const NO_EVENTS: readonly PublicEventDto[] = [];

@Component({
  selector: 'app-calendar-page',
  imports: [
    CalendarGrid,
    DayList,
    MatButton,
    MatIconButton,
    MatIcon,
    MatFormField,
    MatLabel,
    MatSelect,
    MatOption,
  ],
  templateUrl: './calendar-page.html',
  styleUrl: './calendar-page.scss',
})
export class CalendarPage {
  private readonly api = inject(PublicEventsApi);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);

  protected readonly today = clubToday();
  protected readonly compact = injectIsCompact();
  protected readonly month = signal(monthOf(this.today));
  protected readonly state = signal<CalendarState>({ kind: 'loading' });
  protected readonly team = signal<TeamFilter>(null);
  protected readonly selectedDay = signal<string | null>(null);

  protected readonly title = computed(() => {
    const { name, year } = formatMonthTitle(this.month());
    return `${name} ${year}`;
  });
  // Lower case, for use inside a sentence (the heading is capitalised).
  protected readonly monthPhrase = computed(
    () => `${formatMonthName(this.month())} ${this.month().slice(0, 4)}`,
  );
  protected readonly navigation = computed(() =>
    monthNavigation(this.month(), this.today),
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
  protected readonly byDate = computed(() => eventsByDate(this.filtered()));
  protected readonly dayEvents = computed(() => {
    const day = this.selectedDay();
    return day === null ? NO_EVENTS : (this.byDate().get(day) ?? NO_EVENTS);
  });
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
    // the page shows what the URL says.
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
    if (month !== null) this.month.set(month);
  }

  protected goToToday(): void {
    this.month.set(monthOf(this.today));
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
    this.dialog.open(EventDetailDialog, { data: event });
  }

  private applyRouteTeam(): void {
    const teamParam = this.route.snapshot.queryParamMap.get('equipe');
    if (teamParam === '') this.location.replaceState(CALENDAR_PATH, '');
    this.team.set(teamParam === '' ? null : teamParam);
  }

  private resetSelectedDay(): void {
    this.selectedDay.set(
      defaultSelectedDay(this.month(), this.today, [...this.byDate().keys()]),
    );
  }
}
