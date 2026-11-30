import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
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
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltip } from '@angular/material/tooltip';
import { filter, map, of, switchMap } from 'rxjs';
import {
  expenseReportLabel,
  formatEuros,
  type ExpenseReportDetailDto,
  type ExpenseReportDto,
  type ExpenseReportsResponse,
  type ExpenseState,
} from '@pumas/shared-contracts';
import { ExpenseReportsService } from '../../core/expense-reports/expense-reports.service';
import {
  ALL_CHIP,
  fromChip,
  keepAllChipSelected,
} from '../../shared/chips/filter-chip';
import { injectCutTexts } from '../../shared/cut-text/cut-text';
import { ExpenseReportActions } from '../../shared/expense-reports/expense-report-actions';
import {
  formatDay,
  formatShortDay,
} from '../../shared/expense-reports/expense-display';
import {
  openExpenseDetailDialog,
  type ExpenseDetailResult,
} from '../../shared/expense-reports/expense-report-detail-dialog';
import { openExpenseReportDialog } from '../../shared/expense-reports/expense-report-dialog';
import { ExpenseStatePill } from '../../shared/expense-reports/expense-state';
import { TicketCount } from '../../shared/expense-reports/ticket-count';
import { Page } from '../../shared/page/page';
import { BUREAU_ADMIN_BREADCRUMB } from '../bureau-admin-hub/bureau-admin-breadcrumb';
import { StorageMeter } from './storage-meter';

const LOAD_FAILED = 'Chargement des notes impossible, réessayez plus tard.';

/**
 * All the club's expense reports, the most recent first (API order), for the
 * bureau: a fixed-column table, cards below 1200 px. Two client-side filters
 * (state, team) combine. A report is paid or unpaid from its row; the other
 * actions (open, edit, delete) sit in the row menu. A payment patches the
 * row, any other change reloads the list.
 */
@Component({
  selector: 'app-expense-reports-admin',
  imports: [
    NgTemplateOutlet,
    Page,
    MatButtonModule,
    MatChipsModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatMenuModule,
    MatSelectModule,
    MatTooltip,
    ExpenseStatePill,
    StorageMeter,
    TicketCount,
  ],
  templateUrl: './expense-reports-admin.html',
  styleUrl: './expense-reports-admin.scss',
})
export class ExpenseReportsAdmin {
  private readonly reportsService = inject(ExpenseReportsService);
  private readonly actions = inject(ExpenseReportActions);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly breadcrumb = BUREAU_ADMIN_BREADCRUMB;
  protected readonly allChip = ALL_CHIP;
  protected readonly fromChip = fromChip;
  protected readonly keepAllChipSelected = keepAllChipSelected;

  private readonly response = signal<ExpenseReportsResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly stateFilter = signal<ExpenseState | null>(null);
  protected readonly teamFilter = signal<string | null>(null);

  protected readonly teams = computed(() => this.response()?.teams ?? []);
  protected readonly storage = computed(() => this.response()?.storage ?? null);
  /** « Nouvelle note » needs the teams of a loaded list. */
  protected readonly canCreate = computed(
    () => this.response() !== null && this.errorMessage() === null,
  );

  protected readonly rows = computed(() => {
    const state = this.stateFilter();
    const team = this.teamFilter();
    return (this.response()?.reports ?? [])
      .filter(
        (r) =>
          (state === null || r.state === state) &&
          (team === null || r.teamId === team),
      )
      .map((r) => {
        const label = expenseReportLabel(r);
        return {
          report: r,
          label,
          day: formatDay(r.tripDate),
          shortDay: formatShortDay(r.tripDate),
          total: formatEuros(r.totalCents),
          paidTip: r.paidOn === null ? '' : `Payé le ${formatDay(r.paidOn)}`,
          exported: formatDay(r.exportedOn),
          payLabel: `Marquer payée la note ${label}`,
          menuLabel: `Autres actions pour la note ${label}`,
        };
      });
  });

  protected readonly countLabel = computed(() => {
    const n = this.rows().length;
    return `${n} ${n > 1 ? 'notes' : 'note'}`;
  });

  /** Below 960 px (shell compact format): full-screen dialogs. */
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /** Cards below 1200 px: the fixed columns need that width. */
  protected readonly useCards = toSignal(
    this.breakpoints
      .observe('(max-width: 1199.98px)')
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  private readonly cutLines = viewChildren<ElementRef<HTMLElement>>('cutText');

  /** Texts cut by the ellipsis: only they get a tooltip. */
  protected readonly cutTexts = injectCutTexts(this.cutLines, () => {
    this.rows();
    this.useCards();
  });

  constructor() {
    this.load();
  }

  protected create(): void {
    this.openForm(null);
  }

  protected setState(state: ExpenseState | null): void {
    this.stateFilter.set(state);
  }

  protected setTeam(team: string | null): void {
    this.teamFilter.set(team);
  }

  protected open(report: ExpenseReportDto): void {
    openExpenseDetailDialog(this.dialog, this.isCompact(), {
      report,
      scope: 'bureau',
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

  protected edit(report: ExpenseReportDto): void {
    this.actions
      .loadForEdit(report.id, () => this.load())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((detail) => this.openForm(detail));
  }

  protected pay(report: ExpenseReportDto): void {
    this.actions
      .pay(report.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((updated) => this.replace(updated));
  }

  protected unpay(report: ExpenseReportDto): void {
    this.actions
      .unpay(report.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((updated) => this.replace(updated));
  }

  protected remove(report: ExpenseReportDto): void {
    this.actions
      .confirmDelete(report)
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load());
  }

  /** Puts an updated report in place, without reloading the list. */
  private replace(updated: ExpenseReportDetailDto): void {
    this.response.update((response) =>
      response === null
        ? null
        : {
            ...response,
            reports: response.reports.map((r) =>
              r.id === updated.id ? updated : r,
            ),
          },
    );
  }

  private openForm(report: ExpenseReportDetailDto | null): void {
    const response = this.response();
    openExpenseReportDialog(this.dialog, this.isCompact(), {
      scope: 'bureau',
      teams: response?.teams ?? [],
      report,
      storageFull: response?.ticketStorageFull ?? false,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load());
  }

  private load(): void {
    this.reportsService
      .list('bureau')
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
