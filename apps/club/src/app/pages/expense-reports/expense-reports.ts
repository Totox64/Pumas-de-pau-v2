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
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { filter, map, of, switchMap } from 'rxjs';
import {
  expenseReportLabel,
  formatEuros,
  type ExpenseReportDetailDto,
  type ExpenseReportDto,
  type ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import { ExpenseReportsService } from '../../core/expense-reports/expense-reports.service';
import { injectCutTexts } from '../../shared/cut-text/cut-text';
import { ExpenseReportActions } from '../../shared/expense-reports/expense-report-actions';
import { ExpenseStatePill } from '../../shared/expense-reports/expense-state';
import {
  openExpenseDetailDialog,
  type ExpenseDetailResult,
} from '../../shared/expense-reports/expense-report-detail-dialog';
import { openExpenseReportDialog } from '../../shared/expense-reports/expense-report-dialog';
import {
  formatDay,
  formatShortDay,
} from '../../shared/expense-reports/expense-display';
import { TicketCount } from '../../shared/expense-reports/ticket-count';
import { Page } from '../../shared/page/page';

const LOAD_FAILED = 'Chargement des notes impossible, réessayez plus tard.';

/**
 * Expense reports of the coach's teams, the most recent first (API order):
 * a fixed-column table, cards below 960 px. A row opens the detail, where the
 * coach can edit or delete the report; the list reloads after a change.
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
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  private readonly response = signal<ExpenseReportsResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly rows = computed(() =>
    (this.response()?.reports ?? []).map((r) => ({
      report: r,
      label: expenseReportLabel(r),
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

  private readonly cutLines = viewChildren<ElementRef<HTMLElement>>('cutText');

  /** Places cut by the ellipsis: only they get a tooltip. */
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
    openExpenseDetailDialog(this.dialog, this.isCompact(), {
      report,
      scope: 'coach',
    })
      .pipe(
        switchMap((result: ExpenseDetailResult) => {
          if (result.edit) {
            return this.actions
              .loadForEdit(report.id, () => this.load())
              .pipe(map((detail) => ({ changed: false, detail })));
          }
          return of({ changed: result.changed, detail: null });
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ changed, detail }) => {
        if (detail) this.openForm(detail);
        else if (changed) this.load();
      });
  }

  private openForm(report: ExpenseReportDetailDto | null): void {
    const response = this.response();
    openExpenseReportDialog(this.dialog, this.isCompact(), {
      scope: 'coach',
      teams: response?.teams ?? [],
      report,
      storageFull: response?.ticketStorageFull ?? false,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load());
  }

  private load(): void {
    this.reportsService
      .list('coach')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.response.set(response);
          this.errorMessage.set(null);
          this.loading.set(false);
        },
        error: () => {
          this.errorMessage.set(LOAD_FAILED);
          this.loading.set(false);
        },
      });
  }
}
