import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { filter, map, type Subscription } from 'rxjs';
import {
  expenseReportLabel,
  expenseTeamName,
  formatEuros,
  type ExpenseReportDetailDto,
  type ExpenseReportDto,
  type ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import { LOAD_FAILED_MESSAGE } from '../../shared/expense-reports/expense-messages';
import { ExpenseReportsService } from '../../core/expense-reports/expense-reports.service';
import { injectCutTexts } from '../../shared/cut-text/cut-text';
import { ExpenseReportActions } from '../../shared/expense-reports/expense-report-actions';
import { ExpenseStatePill } from '../../shared/expense-reports/expense-state';
import {
  formatDay,
  formatShortDay,
  placeOrPurpose,
} from '../../shared/expense-reports/expense-display';
import { TicketCount } from '../../shared/expense-reports/ticket-count';
import { Page } from '../../shared/page/page';

/**
 * Expense reports of the coach's teams and the coach's own Club reports, the
 * most recent first (API order): a fixed-column table, cards below 960 px.
 * A row opens the detail, where the coach can edit or delete the report; the
 * list reloads after a change.
 */
@Component({
  selector: 'app-expense-reports',
  imports: [
    Page,
    MatButtonModule,
    MatIconModule,
    MatTooltip,
    ExpenseStatePill,
    TicketCount,
  ],
  templateUrl: './expense-reports.html',
  styleUrl: './expense-reports.scss',
})
export class ExpenseReports {
  private readonly reportsService = inject(ExpenseReportsService);
  private readonly actions = inject(ExpenseReportActions);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);
  /** The list load in progress, if any. */
  private listRequest?: Subscription;

  private readonly response = signal<ExpenseReportsResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly rows = computed(() =>
    (this.response()?.reports ?? []).map((r) => ({
      report: r,
      label: expenseReportLabel(r),
      teamName: expenseTeamName(r),
      placeOrPurpose: placeOrPurpose(r),
      day: formatDay(r.tripDate),
      shortDay: formatShortDay(r.tripDate),
      total: formatEuros(r.totalCents),
    })),
  );

  /** Below 960 px (shell compact format): cards, full-screen dialogs. */
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /** « Nouvelle note » needs the teams of a loaded list. */
  protected readonly canCreate = computed(
    () => this.response() !== null && this.errorMessage() === null,
  );

  private readonly teamTexts =
    viewChildren<ElementRef<HTMLElement>>('teamText');
  private readonly placeTexts =
    viewChildren<ElementRef<HTMLElement>>('placeText');
  private readonly cutLines = computed(() => [
    ...this.teamTexts(),
    ...this.placeTexts(),
  ]);

  /** Texts cut by the ellipsis (team, place): only they get a tooltip. */
  protected readonly cutTexts = injectCutTexts(this.cutLines, () => {
    this.rows();
    this.isCompact();
  });

  constructor() {
    this.load();
  }

  protected create(): void {
    this.openForm(null);
  }

  protected open(report: ExpenseReportDto): void {
    this.actions
      .openDetail(report, 'coach', this.isCompact(), () => this.load())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ changed, detail }) => {
        if (changed) this.load();
        if (detail) this.openForm(detail);
      });
  }

  private openForm(report: ExpenseReportDetailDto | null): void {
    this.actions
      .openForm('coach', this.isCompact(), this.response(), report)
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load());
  }

  /** Reloads the list; a newer load cancels the one in progress. */
  private load(): void {
    this.listRequest?.unsubscribe();
    this.listRequest = this.reportsService
      .list('coach')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.response.set(response);
          this.errorMessage.set(null);
          this.loading.set(false);
        },
        error: () => {
          this.errorMessage.set(LOAD_FAILED_MESSAGE);
          this.loading.set(false);
        },
      });
  }
}
