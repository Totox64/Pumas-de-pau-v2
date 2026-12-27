import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  type MatDialog,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { filter, map, type Observable } from 'rxjs';
import {
  expenseLineLabel,
  EXPENSE_ERROR_CODES,
  expenseReportLabel,
  isClubReport,
  formatEuros,
  type ExpenseReportDetailDto,
  type ExpenseReportDto,
  type ExpenseScope,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';
import { ExpenseReportsService } from '../../core/expense-reports/expense-reports.service';
import type { DialogAction } from '../dialog/dialog-action';
import { frameDialogConfig } from '../dialog/dialog-config';
import { DialogFrame, DialogNote } from '../dialog/dialog-frame';
import { ExpenseReportActions } from './expense-report-actions';
import { ExpenseStatePill } from './expense-state';
import {
  formatDay,
  formatInstantDay,
  formatLongDay,
  matchLabel,
} from './expense-display';
import { expenseFailureMessage } from './expense-messages';

export interface ExpenseDetailDialogData {
  readonly report: ExpenseReportDto;
  readonly scope: ExpenseScope;
}

/**
 * `changed`: the report was modified or deleted here, the list must reload;
 * `edit`: the user asked to edit it, the caller opens the form.
 */
export interface ExpenseDetailResult {
  readonly changed: boolean;
  readonly edit: boolean;
}

/**
 * Read-only view of an expense report with the actions its role and state
 * allow. Shows the list's data at once, then completes it with the expenses
 * and tickets once the detail is loaded.
 */
@Component({
  selector: 'app-expense-detail-dialog',
  imports: [DialogFrame, DialogNote, ExpenseStatePill, MatIconModule],
  templateUrl: './expense-report-detail-dialog.html',
  styleUrl: './expense-report-detail-dialog.scss',
})
export class ExpenseDetailDialog {
  private readonly data = inject<ExpenseDetailDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<ExpenseDetailDialog, ExpenseDetailResult>>(
      MatDialogRef,
    );
  private readonly reports = inject(ExpenseReportsService);
  private readonly actions = inject(ExpenseReportActions);
  private readonly destroyRef = inject(DestroyRef);

  private readonly detail = signal<ExpenseReportDetailDto | null>(null);
  /** Something changed on the server: the close value. */
  private changed = false;

  protected readonly report = computed<ExpenseReportDto>(
    () => this.detail() ?? this.data.report,
  );
  protected readonly lines = computed(() =>
    (this.detail()?.lines ?? []).map((line) => ({
      label: expenseLineLabel(line),
      comment: line.comment,
      amount: formatEuros(line.amountCents),
    })),
  );
  protected readonly tickets = computed(() => {
    const report = this.detail();
    return (report?.tickets ?? []).map((ticket) => ({
      name: ticket.fileName,
      pdf: ticket.format === 'pdf',
      url: this.reports.ticketUrl(this.data.report.id, ticket.id),
    }));
  });
  /** Refusal of the loading (the report may be gone). */
  protected readonly error = signal<string | null>(null);
  private readonly missing = signal(false);
  protected readonly busy = signal(false);

  protected readonly title = computed(() => expenseReportLabel(this.report()));
  protected readonly meta = computed(() =>
    formatLongDay(this.report().tripDate),
  );
  protected readonly paid = computed(() => this.report().state === 'paid');
  protected readonly paidLine = computed(() => {
    const r = this.report();
    return r.state === 'paid' && r.paidOn !== null
      ? `le ${formatDay(r.paidOn)} par ${r.paidByName ?? ''}`.trim()
      : null;
  });
  protected readonly pairs = computed(() => {
    const r = this.report();
    const deposited = {
      label: 'Déposée',
      value: `par ${r.createdByName}, le ${formatInstantDay(r.createdAt)}`,
    };
    if (isClubReport(r)) {
      return [
        { label: 'Personne à rembourser', value: r.payeeName },
        { label: 'Motif', value: r.purpose ?? '' },
        ...(r.place === null ? [] : [{ label: 'Lieu', value: r.place }]),
        deposited,
      ];
    }
    return [
      { label: 'Personne à rembourser', value: r.payeeName },
      { label: 'Lieu', value: r.place ?? '' },
      { label: 'Match', value: matchLabel(r) },
      deposited,
    ];
  });
  protected readonly total = computed(() =>
    formatEuros(this.report().totalCents),
  );
  protected readonly locked = computed(
    () => this.data.scope === 'coach' && this.paid() && !this.missing(),
  );

  private readonly editAction = computed<DialogAction>(() => ({
    label: 'Modifier',
    testId: 'edit',
    disabled: this.busy(),
    run: () => this.edit(),
  }));
  private readonly exportAction = computed<DialogAction>(() => ({
    label: 'Exporter',
    testId: 'export',
    disabled: this.busy(),
    busy: this.busy(),
    run: () => this.change(this.actions.export(this.data.report.id)),
  }));
  protected readonly primaryAction = computed<DialogAction | undefined>(() => {
    if (this.missing()) return undefined;
    // Edit opens another screen: in the coach's menu, never the primary.
    if (this.data.scope === 'coach') return undefined;
    return this.paid()
      ? this.exportAction()
      : {
          label: 'Marquer payée',
          testId: 'pay',
          disabled: this.busy(),
          busy: this.busy(),
          run: () => this.change(this.actions.pay(this.data.report.id)),
        };
  });
  protected readonly menuActions = computed<readonly DialogAction[]>(() => {
    if (this.missing()) return [];
    const remove: DialogAction = {
      label: 'Supprimer',
      testId: 'delete',
      danger: true,
      disabled: this.busy(),
      run: () => this.remove(),
    };
    if (this.data.scope === 'coach')
      return this.paid() ? [] : [this.editAction(), remove];
    return this.paid()
      ? [
          {
            label: 'Repasser à non payé',
            testId: 'unpay',
            disabled: this.busy(),
            run: () => this.change(this.actions.unpay(this.data.report.id)),
          },
          remove,
        ]
      : [this.editAction(), this.exportAction(), remove];
  });

  constructor() {
    // Opened with `disableClose`: Escape and backdrop clicks go through
    // `close()`, so every close path reports `changed` and waits for the
    // action in progress.
    this.ref
      .backdropClick()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.close());
    this.ref
      .keydownEvents()
      .pipe(
        filter((e) => e.key === 'Escape'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.close());
    this.reports
      .get(this.data.report.id)
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (report) => this.detail.set(report),
        error: (err: unknown) => {
          this.error.set(expenseFailureMessage(err));
          if (
            apiErrorCode(err) === EXPENSE_ERROR_CODES.EXPENSE_REPORT_NOT_FOUND
          ) {
            this.missing.set(true);
            this.changed = true;
          }
        },
      });
  }

  protected close(): void {
    if (this.busy()) return;
    this.ref.close({ changed: this.changed, edit: false });
  }

  private edit(): void {
    if (this.busy()) return;
    this.ref.close({ changed: this.changed, edit: true });
  }

  /** Runs a change (state, export); the report is updated in place. */
  private change(update: Observable<ExpenseReportDetailDto>): void {
    this.busy.set(true);
    update.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (report) => {
        this.detail.set(report);
        this.changed = true;
      },
      complete: () => this.busy.set(false),
    });
  }

  private remove(): void {
    this.actions
      .confirmDelete(this.report())
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.ref.close({ changed: true, edit: false }));
  }
}

/** Opens {@link ExpenseDetailDialog}. */
export function openExpenseDetailDialog(
  dialog: MatDialog,
  compact: boolean,
  data: ExpenseDetailDialogData,
): Observable<ExpenseDetailResult> {
  return dialog
    .open<ExpenseDetailDialog, ExpenseDetailDialogData, ExpenseDetailResult>(
      ExpenseDetailDialog,
      {
        ...frameDialogConfig(compact, '560px'),
        data,
        disableClose: true,
        autoFocus: 'first-tabbable',
      },
    )
    .afterClosed()
    .pipe(map((result) => result ?? { changed: false, edit: false }));
}
