import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  EVENT_WINDOW_MAX_DAYS,
  attendanceRate,
  clubToday,
  hasRole,
  seasonStart,
  windowDays,
  type AttendanceCountsDto,
  type AttendanceRateTeamDto,
} from '@pumas/shared-contracts';
import { Subject, catchError, map, of, switchMap } from 'rxjs';
import {
  ALL_CHIP,
  fromChip,
  keepAllChipSelected,
} from '../../shared/chips/filter-chip';
import { AttendanceService } from '../../core/attendance/attendance.service';
import { AuthService } from '../../core/auth/auth.service';
import { Page } from '../../shared/page/page';

/** One type (trainings or matches) of a player row, ready to display. */
export interface RateView {
  readonly counts: AttendanceCountsDto;
  /** `null` without a counted event. */
  readonly rate: number | null;
  readonly present: number;
  readonly absent: number;
  readonly unanswered: number;
}

const view = (counts: AttendanceCountsDto): RateView => {
  const share = (n: number) =>
    counts.counted ? (n / counts.counted) * 100 : 0;
  return {
    counts,
    rate: attendanceRate(counts),
    present: share(counts.present),
    absent: share(counts.absent),
    unanswered: share(counts.unanswered),
  };
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n > 1 ? many : one}`;

/** Attendance rates screen (`/presences`). */
@Component({
  selector: 'app-attendance-rates',
  imports: [
    Page,
    MatButtonModule,
    MatChipsModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  templateUrl: './attendance-rates.html',
  styleUrl: './attendance-rates.scss',
})
export class AttendanceRates implements OnInit {
  private readonly attendance = inject(AttendanceService);
  private readonly auth = inject(AuthService);
  private readonly breakpoints = inject(BreakpointObserver);

  private readonly today = clubToday();
  protected readonly from = signal(seasonStart(this.today));
  protected readonly to = signal(this.today);
  protected readonly teams = signal<readonly AttendanceRateTeamDto[] | null>(
    null,
  );
  protected readonly failed = signal(false);
  private readonly chosenTeam = signal<string | null>(null);

  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  private readonly isStaffOrPlayer = computed(
    () =>
      hasRole(this.auth.roles(), 'coach') ||
      hasRole(this.auth.roles(), 'joueur'),
  );
  protected readonly summary = computed(() => {
    const teams = this.teams() ?? [];
    if (this.isStaffOrPlayer()) {
      return { label: 'Vos équipes', names: teams.map((t) => t.team.name) };
    }
    const firstNames = teams.flatMap((t) => t.rows.map((r) => r.firstName));
    return { label: 'Vos enfants', names: [...new Set(firstNames)] };
  });

  /** The team filter only makes sense when several teams list several players. */
  protected readonly showTeamFilter = computed(
    () => (this.teams() ?? []).filter((t) => t.rows.length > 1).length > 1,
  );
  /** `null` shows every team ("Toutes"). */
  protected readonly selectedTeam = computed(() => {
    const chosen = this.chosenTeam();
    return (this.teams() ?? []).some((t) => t.team.id === chosen)
      ? chosen
      : null;
  });
  protected readonly shownTeams = computed(() =>
    (this.teams() ?? []).filter(
      (t) =>
        !this.showTeamFilter() ||
        this.selectedTeam() === null ||
        t.team.id === this.selectedTeam(),
    ),
  );
  protected readonly allChip = ALL_CHIP;
  protected readonly keepAllChipSelected = keepAllChipSelected;

  protected readonly view = view;
  protected readonly countsText = (v: RateView): string =>
    [
      plural(v.counts.present, 'présent', 'présents'),
      plural(v.counts.absent, 'absent', 'absents'),
      `${v.counts.unanswered} sans réponse`,
    ].join(' · ');
  protected readonly trainingsLabel = (n: number) =>
    plural(n, 'entraînement', 'entraînements');
  protected readonly matchesLabel = (n: number) => plural(n, 'match', 'matchs');

  /** Each load cancels the previous one: a slow answer never wins. */
  private readonly loads = new Subject<void>();

  constructor() {
    this.loads
      .pipe(
        switchMap(() => {
          this.failed.set(false);
          this.teams.set(null);
          return this.attendance.rates(this.from(), this.to()).pipe(
            map((teams) => ({ teams })),
            catchError(() => of(null)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (result) this.teams.set(result.teams);
        else this.failed.set(true);
      });
  }

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loads.next();
  }

  protected setPeriod(bound: 'from' | 'to', input: HTMLInputElement): void {
    const next = { from: this.from(), to: this.to(), [bound]: input.value };
    // Same bounds as the API: an out-of-bounds period is never requested.
    if (
      !next.from ||
      !next.to ||
      next.from > next.to ||
      windowDays(next.from, next.to) > EVENT_WINDOW_MAX_DAYS
    ) {
      input.value = this[bound]();
      return;
    }
    this.from.set(next.from);
    this.to.set(next.to);
    this.load();
  }

  protected selectTeam(value: string | undefined): void {
    this.chosenTeam.set(fromChip(value));
  }
}
